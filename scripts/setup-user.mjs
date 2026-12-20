// Creates the admin or changes the password, which ends all sessions:
//   npm run setup-user -- admin@example.com
// The password is asked for, so it does not stay in the terminal's history.
import { createInterface } from "readline";
import { Writable } from "stream";
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { MIN_PASSWORD_LENGTH, isEmail } from "../src/lib/login-rules.mjs";
import { hashPassword } from "../src/lib/password.mjs";
import { readServiceAccount } from "../src/lib/service-account.mjs";

const stop = (message) => {
  console.error(message);
  process.exit(1);
};

const email = process.argv[2]?.trim().toLowerCase();
if (!isEmail(email || "")) {
  stop("Usage: npm run setup-user -- <email>");
}
if (process.argv[3]) {
  stop("Leave out the password; it is asked for in the next step.");
}

// Typed characters are not shown.
const hidden = new Writable({ write: (_chunk, _encoding, done) => done() });
const input = createInterface({
  input: process.stdin,
  output: hidden,
  terminal: process.stdin.isTTY,
});
const lines = input[Symbol.asyncIterator]();
const ask = async (question) => {
  process.stdout.write(question);
  const { value } = await lines.next();
  process.stdout.write("\n");
  return value || "";
};

const password = await ask(`New password, at least ${MIN_PASSWORD_LENGTH} characters: `);
if (password.length < MIN_PASSWORD_LENGTH) stop("The password is too short.");
if ((await ask("The same password again: ")) !== password) {
  stop("The two passwords are different.");
}
input.close();

const app = process.env.FIRESTORE_EMULATOR_HOST
  ? initializeApp({ projectId: "demo-test" })
  : initializeApp({ credential: cert(readServiceAccount()) });
await getFirestore(app)
  .doc("users/admin")
  .set({ email, role: "admin", ...hashPassword(password) });

console.log("The admin was saved. Everyone has to log in again.");
process.exit(0);
