// Stores the Firebase service account in .env.local:
//   npm run setup-firebase -- "C:\path\to\downloaded-key.json"
import { readFileSync, writeFileSync } from "fs";
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const ENV_FILE = ".env.local";
const NAME = "FIREBASE_SERVICE_ACCOUNT";
const stop = (message) => {
  console.error(message);
  process.exit(1);
};

const keyPath = process.argv[2];
if (!keyPath) stop('Usage: npm run setup-firebase -- "path to the key file"');

let account;
try {
  account = JSON.parse(readFileSync(keyPath, "utf8"));
} catch {
  stop("The key file could not be read.");
}
if (account.type !== "service_account" || !account.private_key) {
  stop("This is not a service account key.");
}
const { projects } = JSON.parse(readFileSync(".firebaserc", "utf8"));
if (account.project_id !== projects.default) {
  stop(`This key belongs to ${account.project_id}, not to ${projects.default}.`);
}

try {
  const app = initializeApp({ credential: cert(account) });
  const admin = await getFirestore(app).doc("users/admin").get();
  if (!admin.exists) console.warn("There is no admin yet: npm run setup-user");
} catch (error) {
  stop(`The key does not open the database: ${error.message}`);
}

const line = `${NAME}=${Buffer.from(JSON.stringify(account)).toString("base64")}`;
const env = readFileSync(ENV_FILE, "utf8");
const pattern = new RegExp(`^${NAME}=.*$`, "m");
writeFileSync(
  ENV_FILE,
  pattern.test(env) ? env.replace(pattern, line) : `${env.trimEnd()}\n${line}\n`,
);

console.log(`The key works and was saved in ${ENV_FILE} as ${NAME}.`);
console.log(`Add the same ${NAME} line to the environment variables of the hosting.`);
console.log("Then delete the downloaded key file.");
process.exit(0);
