import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import {
  checkAdvance,
  checkEmployee,
  checkId,
  checkWork,
  InvalidRecordError,
} from "@/lib/record-schema";
import { getDb } from "@/lib/server/db";

// The employees, the work each one did and the upad (advance) each one took.
const employees = () => getDb().collection("employees");
const workEntries = () => getDb().collection("employeeWork");
const advances = () => getDb().collection("employeeAdvances");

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

const listRecords = async (collection) =>
  (await collection.get()).docs.map(toRecord);

// Adds an entry of an employee, or changes the one with `id`. Read in a
// transaction, so that nothing is added to an employee who is being deleted.
const saveEntry = (collection, id, entry) => {
  const reference = id ? collection.doc(checkId(id, "id")) : collection.doc();
  return getDb().runTransaction(async (transaction) => {
    const employee = await transaction.get(employees().doc(entry.employeeId));
    if (!employee.exists) {
      throw new InvalidRecordError("This employee no longer exists.");
    }
    if (!id) {
      transaction.create(reference, {
        ...entry,
        createdAt: FieldValue.serverTimestamp(),
      });
      return;
    }
    const current = await transaction.get(reference);
    if (!current.exists) throw new InvalidRecordError("This entry no longer exists.");
    // An entry never moves to another employee.
    if (current.data().employeeId !== entry.employeeId) {
      throw new InvalidRecordError("This entry belongs to another employee.");
    }
    transaction.update(reference, entry);
  });
};

export const employeeActions = {
  loadEmployees: async () => {
    const [employeeList, work, advanceList] = await Promise.all(
      [employees(), workEntries(), advances()].map(listRecords),
    );
    return { employees: employeeList, work, advances: advanceList };
  },

  saveEmployee: async ({ id, record }) => {
    const employee = checkEmployee(record);
    if (id) {
      await employees().doc(checkId(id, "id")).update(employee);
      return id;
    }
    const reference = await employees().add({
      ...employee,
      createdAt: FieldValue.serverTimestamp(),
    });
    return reference.id;
  },

  // Removes the employee with all work and upad. The employee goes last, so a
  // delete that stopped halfway can be run again.
  deleteEmployee: async ({ id }) => {
    const reference = employees().doc(checkId(id, "id"));
    for (const collection of [workEntries(), advances()]) {
      const own = collection.where("employeeId", "==", reference.id).limit(BATCH_SIZE);
      let snapshot = await own.get();
      while (!snapshot.empty) {
        const batch = getDb().batch();
        snapshot.docs.forEach((doc) => batch.delete(doc.ref));
        await batch.commit();
        snapshot = await own.get();
      }
    }
    await reference.delete();
  },

  saveWork: async ({ id, record }) => {
    const work = checkWork(record);
    // Added in paise, so that no fraction is lost. Each row keeps its own total.
    const addUp = (records) =>
      records.reduce((sum, record) => sum + Math.round(record.amount * 100), 0) / 100;
    const items = work.items.map((item) => ({ ...item, amount: addUp(item.lines) }));
    const total = addUp(items);
    await saveEntry(workEntries(), id, { ...work, items, total });
  },

  deleteWork: async ({ id }) => {
    await workEntries().doc(checkId(id, "id")).delete();
  },

  saveAdvance: async ({ id, record }) => {
    await saveEntry(advances(), id, checkAdvance(record));
  },

  deleteAdvance: async ({ id }) => {
    await advances().doc(checkId(id, "id")).delete();
  },
};
