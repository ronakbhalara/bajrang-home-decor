import {
  createHmac,
  timingSafeEqual,
} from "crypto";

const getSessionSecret = () => process.env.ADMIN_SESSION_SECRET_KEY;

const encode = (value) =>
  Buffer.from(value, "utf8").toString("base64url");

const decode = (value) =>
  Buffer.from(value, "base64url").toString("utf8");

const MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

// Strict: the cookie is never sent along from another website.
const buildCookie = (value, maxAgeSeconds) =>
  [
    `admin_session=${value}`,
    "HttpOnly",
    "SameSite=Strict",
    "Path=/",
    `Max-Age=${maxAgeSeconds}`,
    ...(process.env.NODE_ENV === "production" ? ["Secure"] : []),
  ].join("; ");

export const createSessionCookie = (email, credentialId) =>
  buildCookie(createSessionToken(email, credentialId), MAX_AGE_SECONDS);

export const EXPIRED_SESSION_COOKIE = buildCookie("", 0);

// `credentialId` changes with the password, which ends older sessions.
export function createSessionToken(email, credentialId) {
  const secret = getSessionSecret();
  if (!secret) {
    throw new Error("ADMIN_SESSION_SECRET_KEY is required.");
  }

  const expiresAt = Date.now() + MAX_AGE_SECONDS * 1000;
  const payload = encode(JSON.stringify({ email, credentialId, expiresAt }));
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");

  return `${payload}.${signature}`;
}

export function verifySessionToken(token) {
  const secret = getSessionSecret();
  if (!secret || !token) return null;

  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;

  const expected = createHmac("sha256", secret)
    .update(payload)
    .digest("base64url");
  const suppliedBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);

  if (
    suppliedBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(suppliedBuffer, expectedBuffer)
  ) {
    return null;
  }

  try {
    const session = JSON.parse(decode(payload));
    if (
      typeof session.email !== "string" ||
      typeof session.credentialId !== "string" ||
      !Number.isFinite(session.expiresAt) ||
      session.expiresAt <= Date.now()
    ) {
      return null;
    }

    return { email: session.email, credentialId: session.credentialId };
  } catch {
    return null;
  }
}

export function getSessionFromRequest(request) {
  const cookieHeader = request.headers.get("cookie") || "";
  const sessionCookie = cookieHeader
    .split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith("admin_session="));
  const token = sessionCookie?.slice("admin_session=".length);

  return verifySessionToken(token);
}
