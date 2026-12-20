import "server-only";
import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
  randomUUID,
} from "crypto";
import { gunzipSync, gzipSync } from "zlib";
import { getDb } from "@/lib/server/db";

// The login of the linked WhatsApp. It is kept in the database, as the hosting
// may run several servers and forgets their files. Whoever has it can read and
// send messages, so it is encrypted with a key that is not in the database.
//
//   whatsapp/session               phone, name, connectedAt and which parts are valid
//   whatsapp/session/parts/{id}    the encrypted login, in pieces
//   whatsapp/lock                  the server that uses the login right now
const getSession = () => getDb().doc("whatsapp/session");
const getParts = () => getSession().collection("parts");
const getLock = () => getDb().doc("whatsapp/lock");

// A document holds at most 1 MiB.
const PART_SIZE = 900 * 1024;

const getKey = () => {
  const secret = process.env.ADMIN_SESSION_SECRET_KEY;
  if (!secret) throw new Error("ADMIN_SESSION_SECRET_KEY is missing.");
  return Buffer.from(hkdfSync("sha256", secret, "", "whatsapp-session", 32));
};

const encrypt = (text) => {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getKey(), iv);
  const data = Buffer.concat([cipher.update(gzipSync(text)), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]);
};

const decrypt = (bytes) => {
  const decipher = createDecipheriv(
    "aes-256-gcm",
    getKey(),
    bytes.subarray(0, 12),
  );
  decipher.setAuthTag(bytes.subarray(12, 28));
  return gunzipSync(
    Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]),
  ).toString("utf8");
};

export async function readStatus() {
  const data = (await getSession().get()).data();
  if (!data) return { connected: false };
  return {
    connected: true,
    phone: data.phone,
    // Logins saved by an older version have the name only inside.
    name: data.name ?? (await readNameFromLogin()),
    connectedAt: data.connectedAt,
  };
}

const readNameFromLogin = async () => {
  const login = await readLogin();
  return (login && JSON.parse(login).creds?.me?.name) || "";
};

// The saved login as text, or null when there is none that can be used.
export async function readLogin() {
  const data = (await getSession().get()).data();
  if (!data) return null;
  const parts = await getDb().getAll(
    ...data.parts.map((id) => getParts().doc(id)),
  );
  if (!parts.every(({ exists }) => exists)) return null;
  try {
    return decrypt(Buffer.concat(parts.map((part) => part.data().data)));
  } catch {
    // ADMIN_SESSION_SECRET_KEY was changed.
    return null;
  }
}

// New parts are written first and only then made valid, so an interrupted save
// leaves the older login intact.
export async function writeLogin(text, { phone, name, connectedAt }) {
  const bytes = encrypt(text);
  const version = randomUUID();
  const ids = [];
  for (let start = 0; start < bytes.length; start += PART_SIZE) {
    const id = `${version}-${ids.length}`;
    ids.push(id);
    await getParts()
      .doc(id)
      .set({ data: bytes.subarray(start, start + PART_SIZE) });
  }
  await getSession().set({ phone, name, connectedAt, parts: ids });
  await deleteParts(ids);
}

export async function deleteLogin() {
  await getSession().delete();
  await deleteParts([]);
}

async function deleteParts(keep) {
  const refs = await getParts().listDocuments();
  await Promise.all(
    refs.filter(({ id }) => !keep.includes(id)).map((ref) => ref.delete()),
  );
}

// Two servers using the login at the same time would disturb its encryption.
export const takeLock = (owner, duration) =>
  getDb().runTransaction(async (transaction) => {
    const lock = (await transaction.get(getLock())).data();
    if (lock && lock.owner !== owner && lock.expiresAt > Date.now()) {
      return false;
    }
    transaction.set(getLock(), { owner, expiresAt: Date.now() + duration });
    return true;
  });

export const releaseLock = (owner) =>
  getDb().runTransaction(async (transaction) => {
    const lock = (await transaction.get(getLock())).data();
    if (lock?.owner === owner) transaction.delete(getLock());
  });
