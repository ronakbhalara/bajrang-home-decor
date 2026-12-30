import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import { getPhoneKey } from "@/lib/accounts";
import { compactBill, compactPayment, compactPurchase } from "@/lib/compact";
import {
  checkBill,
  checkExpense,
  checkFollowUp,
  checkId,
  checkPayment,
  checkPhone,
  checkPurchase,
  checkSide,
} from "@/lib/record-schema";
import { getDb } from "@/lib/server/db";

const PAYMENTS = { customer: "customerPayments", supplier: "supplierPayments" };
const getPayments = (side) => PAYMENTS[checkSide(side, "side")];

const collection = (name) => getDb().collection(name);

// Times are sent as milliseconds.
const toRecord = (snapshot) => ({
  id: snapshot.id,
  ...Object.fromEntries(
    Object.entries(snapshot.data()).map(([field, value]) => [
      field,
      value?.toMillis ? value.toMillis() : value,
    ]),
  ),
});

const listRecords = async (query) => (await query.get()).docs.map(toRecord);

// Fields that are no longer stored are removed from the saved document, so a
// discount that was cleared does not stay behind.
const getChanges = (record, compacted) => ({
  ...Object.fromEntries(
    Object.keys(record)
      .filter((field) => !(field in compacted))
      .map((field) => [field, FieldValue.delete()]),
  ),
  ...compacted,
});

const getLatestNumber = async (transaction, name) => {
  const latest = await transaction.get(
    collection(name).orderBy("seriesNumber", "desc").limit(1),
  );
  return latest.empty ? 0 : latest.docs[0].data().seriesNumber;
};

const FIRST_BILL_NUMBER = 1401;

// Bills in the series carry a numeric seriesNumber. Older bills have random
// numbers, so they do not move the series; a number they already use is skipped.
const findNextBillNumber = async (transaction) => {
  const latest = await getLatestNumber(transaction, "estimates");
  let number = latest ? latest + 1 : FIRST_BILL_NUMBER;

  const isUsed = async () =>
    !(
      await transaction.get(
        collection("estimates")
          .where("estimateNumber", "==", String(number))
          .limit(1),
      )
    ).empty;
  while (await isUsed()) number += 1;
  return number;
};

const createNumbered = (name, record) =>
  getDb().runTransaction(async (transaction) => {
    const seriesNumber = (await getLatestNumber(transaction, name)) + 1;
    transaction.create(collection(name).doc(), {
      ...record,
      seriesNumber,
      createdAt: FieldValue.serverTimestamp(),
    });
  });

// What the browser may ask for. Each entry checks its own input.
export const actions = {
  listBills: () =>
    listRecords(collection("estimates").orderBy("createdAt", "desc")),

  getBill: async ({ id }) => {
    const snapshot = await collection("estimates").doc(checkId(id, "id")).get();
    return snapshot.exists ? toRecord(snapshot) : null;
  },

  nextBillNumber: () => getDb().runTransaction(findNextBillNumber, { readOnly: true }),

  // Without an estimateNumber the bill gets the next number of the series.
  createBill: ({ id, record }) => {
    const reference = collection("estimates").doc(checkId(id, "id"));
    const bill = checkBill(record);
    return getDb().runTransaction(async (transaction) => {
      const numbering = {};
      if (!bill.estimateNumber) {
        numbering.seriesNumber = await findNextBillNumber(transaction);
        numbering.estimateNumber = String(numbering.seriesNumber);
      }
      transaction.set(reference, {
        ...compactBill(bill),
        ...numbering,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return numbering.estimateNumber || bill.estimateNumber;
    });
  },

  updateBill: async ({ id, record }) => {
    const bill = checkBill(record);
    await collection("estimates")
      .doc(checkId(id, "id"))
      .update({
        ...getChanges(bill, compactBill(bill)),
        // Older bills also have their own id as a field.
        estimateId: FieldValue.delete(),
        updatedAt: FieldValue.serverTimestamp(),
      });
  },

  deleteBill: async ({ id }) => {
    await collection("estimates").doc(checkId(id, "id")).delete();
  },

  listPurchases: () => listRecords(collection("purchases")),

  savePurchase: async ({ id, record }) => {
    const purchase = checkPurchase(record);
    const compacted = compactPurchase(purchase);
    if (!id) return createNumbered("purchases", compacted);
    await collection("purchases")
      .doc(checkId(id, "id"))
      .update(getChanges(purchase, compacted));
  },

  deletePurchase: async ({ id }) => {
    await collection("purchases").doc(checkId(id, "id")).delete();
  },

  listPayments: ({ side }) => listRecords(collection(getPayments(side))),

  savePayment: async ({ side, id, record }) => {
    const name = getPayments(side);
    const payment = checkPayment(record);
    const compacted = compactPayment(payment);
    if (!id) return createNumbered(name, compacted);
    await collection(name)
      .doc(checkId(id, "id"))
      .update(getChanges(payment, compacted));
  },

  deletePayment: async ({ side, id }) => {
    await collection(getPayments(side)).doc(checkId(id, "id")).delete();
  },

  listFollowUps: () => listRecords(collection("followUps")),

  saveFollowUp: async ({ id, record }) => {
    const followUp = checkFollowUp(record);
    if (!id) {
      await collection("followUps").add({
        ...followUp,
        createdAt: FieldValue.serverTimestamp(),
      });
      return;
    }
    await collection("followUps").doc(checkId(id, "id")).update(followUp);
  },

  deleteFollowUp: async ({ id }) => {
    await collection("followUps").doc(checkId(id, "id")).delete();
  },

  listExpenses: () => listRecords(collection("expenses")),

  saveExpense: async ({ id, record }) => {
    const expense = checkExpense(record);
    if (!id) {
      await collection("expenses").add({
        ...expense,
        createdAt: FieldValue.serverTimestamp(),
      });
      return;
    }
    await collection("expenses").doc(checkId(id, "id")).update(expense);
  },

  deleteExpense: async ({ id }) => {
    await collection("expenses").doc(checkId(id, "id")).delete();
  },

  // Payments belong to a mobile number. When it is corrected on the only bill
  // that has it, the payments go along to the new number.
  movePayments: async ({ side, oldPhone, newPhone }) => {
    const payments = collection(getPayments(side));
    const oldKey = getPhoneKey(checkPhone(oldPhone, "phone"));
    const phone = checkPhone(newPhone, "phone");
    if (!oldKey || oldKey === getPhoneKey(phone)) return;

    const phones =
      side === "customer"
        ? (
            await collection("estimates")
              .select("customerPhone", "isFinalBill")
              .get()
          ).docs
            .map((snapshot) => snapshot.data())
            .filter(({ isFinalBill }) => isFinalBill)
            .map(({ customerPhone }) => customerPhone)
        : (await collection("purchases").select("phone").get()).docs.map(
            (snapshot) => snapshot.data().phone,
          );
    if (phones.some((used) => getPhoneKey(used) === oldKey)) return;

    const batch = getDb().batch();
    (await payments.select("phone").get()).docs
      .filter((snapshot) => getPhoneKey(snapshot.data().phone) === oldKey)
      .forEach(({ ref }) => batch.update(ref, { phone }));
    await batch.commit();
  },
};
