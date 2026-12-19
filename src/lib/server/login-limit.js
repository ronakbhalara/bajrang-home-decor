import "server-only";
import { createHash } from "crypto";
import { getDb } from "@/lib/server/db";

const MAX_ATTEMPTS = 5;
const WINDOW = 15 * 60 * 1000;

// Kept in the database, as the hosting may run several servers at once. The
// address is hashed, so no IP addresses are stored.
const getAttempts = (request) => {
  const address =
    request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    "unknown";
  return getDb()
    .collection("loginAttempts")
    .doc(createHash("sha256").update(address).digest("hex"));
};

// Counts this attempt. Returns false when there were too many.
export const startLoginAttempt = (request) => {
  const attempts = getAttempts(request);
  return getDb().runTransaction(async (transaction) => {
    const data = (await transaction.get(attempts)).data();
    const isOpen = data && data.resetAt > Date.now();
    if (isOpen && data.count >= MAX_ATTEMPTS) return false;
    transaction.set(attempts, {
      count: isOpen ? data.count + 1 : 1,
      resetAt: isOpen ? data.resetAt : Date.now() + WINDOW,
    });
    return true;
  });
};

// After a correct password: forgets this address and everything that expired.
export async function clearLoginAttempts(request) {
  const expired = await getDb()
    .collection("loginAttempts")
    .where("resetAt", "<", Date.now())
    .limit(100)
    .get();
  const batch = getDb().batch();
  batch.delete(getAttempts(request));
  expired.docs.forEach(({ ref }) => batch.delete(ref));
  await batch.commit();
}
