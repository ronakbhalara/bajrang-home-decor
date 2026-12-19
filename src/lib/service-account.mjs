// The Firebase service account, kept as base64 JSON in one server-only
// variable. `npm run setup-firebase` writes it.
export function readServiceAccount() {
  const value = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!value) {
    throw new Error(
      "FIREBASE_SERVICE_ACCOUNT is missing. Run npm run setup-firebase, and add the variable to the hosting too.",
    );
  }
  try {
    const account = JSON.parse(Buffer.from(value, "base64").toString("utf8"));
    if (account.project_id && account.client_email && account.private_key) {
      return account;
    }
  } catch {
    // Reported below, without the value.
  }
  throw new Error("FIREBASE_SERVICE_ACCOUNT is not a valid service account.");
}
