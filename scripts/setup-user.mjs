import { hashPassword } from "../src/lib/password.mjs";

const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
const [email, password] = process.argv.slice(2);

if (!apiKey || !projectId || !email || !password) {
  throw new Error(
    "Usage: npm run setup-user -- <email> <password>. Firebase configuration must be present in .env.local.",
  );
}

const { passwordHash, passwordSalt } = hashPassword(password);
const url =
  `https://firestore.googleapis.com/v1/projects/${projectId}` +
  `/databases/(default)/documents/users/admin?key=${apiKey}`;

const response = await fetch(url, {
  method: "PATCH",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    fields: {
      email: { stringValue: email.trim().toLowerCase() },
      passwordHash: { stringValue: passwordHash },
      passwordSalt: { stringValue: passwordSalt },
      role: { stringValue: "admin" },
    },
  }),
});

if (!response.ok) {
  const error = await response.text();
  throw new Error(`Firestore user setup failed (${response.status}): ${error}`);
}

console.log("Firestore users/admin document created or updated.");
