import {
  createHmac,
  timingSafeEqual,
} from "crypto";

const getSessionSecret = () =>
  process.env.ADMIN_SESSION_SECRET || process.env.ADMIN_PASSWORD;

const encode = (value) =>
  Buffer.from(value, "utf8").toString("base64url");

const decode = (value) =>
  Buffer.from(value, "base64url").toString("utf8");

export function createSessionToken(email, maxAgeSeconds = 60 * 60 * 24 * 7) {
  const secret = getSessionSecret();
  if (!secret) {
    throw new Error("ADMIN_PASSWORD or ADMIN_SESSION_SECRET is required.");
  }

  const expiresAt = Date.now() + maxAgeSeconds * 1000;
  const payload = encode(JSON.stringify({ email, expiresAt }));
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
      !Number.isFinite(session.expiresAt) ||
      session.expiresAt <= Date.now()
    ) {
      return null;
    }

    return { email: session.email };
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
