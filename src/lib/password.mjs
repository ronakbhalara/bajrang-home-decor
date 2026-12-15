import {
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "crypto";

const KEY_LENGTH = 64;

export function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, KEY_LENGTH).toString("hex");
  return { passwordHash: hash, passwordSalt: salt };
}

export function verifyPassword(password, hash, salt) {
  if (!password || !hash || !salt) return false;

  const suppliedHash = scryptSync(password, salt, KEY_LENGTH);
  const storedHash = Buffer.from(hash, "hex");

  return (
    storedHash.length === suppliedHash.length &&
    timingSafeEqual(storedHash, suppliedHash)
  );
}
