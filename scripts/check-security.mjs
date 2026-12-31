// Tries to read the live database as a stranger, without a login:
//   npm run check-security
const { projects } = JSON.parse(
  (await import("fs")).readFileSync(".firebaserc", "utf8"),
);
const key = process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "";
const collections = [
  "estimates",
  "customerPayments",
  "supplierPayments",
  "purchases",
  "followUps",
  "expenses",
  "expenseAccounts",
  "users",
  "loginAttempts",
];

let isOpen = false;
for (const name of collections) {
  // Asks for no fields, so no data is fetched even when it is open.
  const { status } = await fetch(
    `https://firestore.googleapis.com/v1/projects/${projects.default}` +
      `/databases/(default)/documents/${name}?pageSize=1&mask.fieldPaths=__name__&key=${key}`,
  );
  if (status !== 403) isOpen = true;
  console.log(
    `${name}: ${status === 403 ? "closed" : status === 200 ? "OPEN TO EVERYONE" : `unclear (${status})`}`,
  );
}
console.log(isOpen ? "The database is NOT safe yet." : "The database is closed to strangers.");
process.exitCode = isOpen ? 1 : 0;
