import "server-only";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { readServiceAccount } from "@/lib/service-account.mjs";

// The only way to the database. Firestore rules refuse everyone else, so this
// file must never be imported by a component.
export function getDb() {
  const [existing] = getApps();
  if (existing) return getFirestore(existing);

  let options;
  if (process.env.FIRESTORE_EMULATOR_HOST) {
    // The local emulator, used for tests, has no accounts.
    options = { projectId: "demo-test" };
  } else {
    const account = readServiceAccount();
    options = { credential: cert(account), projectId: account.project_id };
  }

  return getFirestore(initializeApp(options));
}
