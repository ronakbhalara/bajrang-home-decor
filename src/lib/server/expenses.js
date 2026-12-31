import "server-only";
import { createHash } from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { getPersonKey } from "@/lib/expense-report";
import {
  checkExpense,
  checkExpenseAccount,
  checkFlag,
  checkId,
  InvalidRecordError,
} from "@/lib/record-schema";
import { getDb } from "@/lib/server/db";

// One account for each person. Every expense belongs to one, by `accountId`.
const accounts = () => getDb().collection("expenseAccounts");
const expenses = () => getDb().collection("expenses");

// A batch of Firestore takes at most 500 writes.
const BATCH_SIZE = 400;

const toRecord = (snapshot) => ({
  id: snapshot.id,
  ...Object.fromEntries(
    Object.entries(snapshot.data()).map(([field, value]) => [
      field,
      value?.toMillis ? value.toMillis() : value,
    ]),
  ),
});

// The same name always gives the same id, so two devices that move the old
// entries at once make one account, not two.
const getLegacyId = (key) =>
  `person-${createHash("sha256").update(key).digest("hex").slice(0, 24)}`;

/**
 * Entries made before there were accounts have only a name. They are put in the
 * account of that name, which is made when missing. Nothing else in them changes.
 */
const assignAccounts = async (accountList, expenseList) => {
  const loose = expenseList.filter(({ accountId }) => !accountId);
  if (!loose.length) return;

  // An open account is chosen before a closed one of the same name.
  const byKey = new Map();
  [...accountList]
    .sort((left, right) => Number(right.isClosed) - Number(left.isClosed))
    .forEach((account) => byKey.set(getPersonKey(account.name), account.id));

  const writes = [];
  // The oldest entry gives the account the spelling of its name.
  [...loose]
    .sort((left, right) => (left.createdAt || 0) - (right.createdAt || 0))
    .forEach((expense) => {
      const key = getPersonKey(expense.name);
      let accountId = byKey.get(key);
      if (!accountId) {
        accountId = getLegacyId(key);
        byKey.set(key, accountId);
        const account = { name: String(expense.name || "").trim() || "No name", isClosed: false };
        accountList.push({ id: accountId, ...account });
        writes.push((batch) =>
          batch.set(accounts().doc(accountId), {
            ...account,
            createdAt: FieldValue.serverTimestamp(),
          }),
        );
      }
      expense.accountId = accountId;
      writes.push((batch) => batch.update(expenses().doc(expense.id), { accountId }));
    });

  for (let start = 0; start < writes.length; start += BATCH_SIZE) {
    const batch = getDb().batch();
    writes.slice(start, start + BATCH_SIZE).forEach((write) => write(batch));
    await batch.commit();
  }
};

// Read in a transaction, so that nothing is added to an account while it closes.
const getOpenAccount = async (transaction, id) => {
  const snapshot = await transaction.get(accounts().doc(id));
  if (!snapshot.exists) throw new InvalidRecordError("This account no longer exists.");
  if (snapshot.data().isClosed) {
    throw new InvalidRecordError("This account is closed. Reopen it to change it.");
  }
  return snapshot.data();
};

// Two open accounts of one person would split the entries between them.
const checkNameIsFree = async (transaction, name, ownId = "") => {
  const key = getPersonKey(name);
  const all = await transaction.get(accounts());
  const isUsed = all.docs.some(
    (doc) =>
      doc.id !== ownId && !doc.data().isClosed && getPersonKey(doc.data().name) === key,
  );
  if (isUsed) {
    throw new InvalidRecordError("This person already has an open account.");
  }
};

export const expenseActions = {
  loadExpenses: async () => {
    const [accountSnapshot, expenseSnapshot] = await Promise.all([
      accounts().get(),
      expenses().get(),
    ]);
    const accountList = accountSnapshot.docs.map(toRecord);
    const expenseList = expenseSnapshot.docs.map(toRecord);
    await assignAccounts(accountList, expenseList);
    return { accounts: accountList, expenses: expenseList };
  },

  createExpenseAccount: async ({ record }) => {
    const { name } = checkExpenseAccount(record);
    const reference = accounts().doc();
    await getDb().runTransaction(async (transaction) => {
      await checkNameIsFree(transaction, name);
      transaction.create(reference, {
        name: name.trim(),
        isClosed: false,
        createdAt: FieldValue.serverTimestamp(),
      });
    });
    return reference.id;
  },

  // Closing keeps the account and its entries; it only moves to History.
  setExpenseAccountClosed: async ({ id, isClosed }) => {
    const reference = accounts().doc(checkId(id, "id"));
    const closing = checkFlag(isClosed, "isClosed");
    await getDb().runTransaction(async (transaction) => {
      const snapshot = await transaction.get(reference);
      if (!snapshot.exists) throw new InvalidRecordError("This account no longer exists.");
      if (!closing) {
        await checkNameIsFree(transaction, snapshot.data().name, reference.id);
      }
      transaction.update(reference, {
        isClosed: closing,
        closedAt: closing ? FieldValue.serverTimestamp() : FieldValue.delete(),
      });
    });
  },

  // Removes a closed account and all its entries for good. The account goes in
  // the last step, so a delete that stopped halfway can be run again.
  deleteExpenseAccount: async ({ id }) => {
    const reference = accounts().doc(checkId(id, "id"));
    const own = expenses().where("accountId", "==", reference.id).limit(BATCH_SIZE);
    let more = true;
    while (more) {
      more = await getDb().runTransaction(async (transaction) => {
        const account = await transaction.get(reference);
        if (!account.exists) return false;
        if (!account.data().isClosed) {
          throw new InvalidRecordError("Close the account before deleting it.");
        }
        const entries = await transaction.get(own);
        entries.docs.forEach((doc) => transaction.delete(doc.ref));
        if (entries.size === BATCH_SIZE) return true;
        transaction.delete(reference);
        return false;
      });
    }
  },

  saveExpense: async ({ id, record }) => {
    const expense = checkExpense(record);
    const reference = id ? expenses().doc(checkId(id, "id")) : expenses().doc();
    await getDb().runTransaction(async (transaction) => {
      const account = await getOpenAccount(transaction, expense.accountId);
      // The name is kept on the entry too, for the backup.
      const stored = { ...expense, name: account.name };
      if (!id) {
        transaction.create(reference, {
          ...stored,
          createdAt: FieldValue.serverTimestamp(),
        });
        return;
      }
      const current = await transaction.get(reference);
      if (!current.exists) throw new InvalidRecordError("This entry no longer exists.");
      // An entry never moves to another person.
      if (current.data().accountId !== expense.accountId) {
        throw new InvalidRecordError("This entry belongs to another account.");
      }
      transaction.update(reference, stored);
    });
  },

  deleteExpense: async ({ id }) => {
    const reference = expenses().doc(checkId(id, "id"));
    await getDb().runTransaction(async (transaction) => {
      const current = await transaction.get(reference);
      if (!current.exists) return;
      const { accountId } = current.data();
      if (accountId) await getOpenAccount(transaction, accountId);
      transaction.delete(reference);
    });
  },
};
