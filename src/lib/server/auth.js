import "server-only";
import { createHash } from "crypto";
import { MAX_PASSWORD_LENGTH } from "@/lib/login-rules.mjs";
import { hashPassword, verifyPassword } from "@/lib/password.mjs";
import { getSessionFromRequest } from "@/lib/session.mjs";
import { getDb } from "@/lib/server/db";

// Reading the profile for every request would be slow. A changed password ends
// the old sessions after at most this time.
const CACHE_TIME = 60 * 1000;
let cached = null;

// A login that is fixed here in the code. It is checked before Firebase.
const CODE_ADMIN = {
  email: "ronak@gmail.com",
  role: "admin",
  ...hashPassword("1468"),
};

const fetchAdminProfile = async () => {
  const snapshot = await getDb().doc("users/admin").get();
  if (!snapshot.exists) return null;
  const { email, role, passwordHash, passwordSalt } = snapshot.data();
  return {
    email: String(email || "").toLowerCase(),
    role,
    passwordHash,
    passwordSalt,
  };
};

// `isCached` tells the caller that the profile may be out of date.
export async function getAdminProfile({ refresh = false } = {}) {
  if (!refresh && cached && Date.now() - cached.startedAt < CACHE_TIME) {
    return { profile: await cached.request, isCached: true };
  }

  const entry = { request: fetchAdminProfile(), startedAt: Date.now() };
  cached = entry;
  try {
    return { profile: await entry.request, isCached: false };
  } catch (error) {
    if (cached === entry) cached = null;
    throw error;
  }
}

// Ties a session to the password it was made with.
export const getCredentialId = (profile) =>
  createHash("sha256").update(String(profile.passwordHash)).digest("base64url");

// The email and password of a request, or null when one is missing.
export const readLogin = (body) => {
  const { email, password } = body || {};
  return typeof email === "string" &&
    typeof password === "string" &&
    email.trim() &&
    password &&
    email.length <= 320 &&
    password.length <= MAX_PASSWORD_LENGTH
    ? { email: email.trim().toLowerCase(), password }
    : null;
};

// The profile of the admin if the email and password are right, else null. The
// password is checked for a wrong email too, so the time the answer takes does
// not tell which of the two was wrong.
export async function checkLogin({ email, password }, { refresh = false } = {}) {
  const isValid = (profile) => {
    const isPasswordValid = verifyPassword(
      password,
      profile?.passwordHash,
      profile?.passwordSalt,
    );
    return (
      isPasswordValid && profile.email === email && profile.role === "admin"
    );
  };

  // The login in the code first, then the one in Firebase.
  if (isValid(CODE_ADMIN)) return CODE_ADMIN;

  const { profile, isCached } = await getAdminProfile({ refresh });
  if (isValid(profile)) return profile;
  if (!isCached) return null;
  // The password may have been changed since the profile was loaded.
  const { profile: current } = await getAdminProfile({ refresh: true });
  return isValid(current) ? current : null;
}

// Without a password only the email changes. Both end the older sessions.
export async function saveLogin({ email, password }) {
  await getDb()
    .doc("users/admin")
    .update({ email, ...(password && hashPassword(password)) });
  cached = null;
}

export async function getAdminSession(request) {
  const session = getSessionFromRequest(request);
  if (!session) return null;

  const isValid = (profile) =>
    profile?.role === "admin" &&
    profile.email === session.email &&
    getCredentialId(profile) === session.credentialId;

  if (isValid(CODE_ADMIN)) return session;

  const { profile, isCached } = await getAdminProfile();
  if (isValid(profile)) return session;
  if (!isCached) return null;
  return isValid((await getAdminProfile({ refresh: true })).profile)
    ? session
    : null;
}

// Other websites must not be able to make the browser send a request here.
const isSameOrigin = (request) => {
  const site = request.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  try {
    const host =
      request.headers.get("x-forwarded-host") || request.headers.get("host");
    return new URL(request.headers.get("origin")).host === host;
  } catch {
    return false;
  }
};

export const jsonResponse = (body, status = 200, headers = {}) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });

export const refuseOtherOrigins = (request) =>
  request.method === "GET" || isSameOrigin(request)
    ? null
    : jsonResponse({ error: "The request was refused." }, 403);

/**
 * Wraps a route handler so that it only runs for the logged-in admin. Every
 * API route except login, logout and session goes through here.
 */
export const withAdmin = (handler) => async (request) => {
  const refused = refuseOtherOrigins(request);
  if (refused) return refused;

  try {
    if (!(await getAdminSession(request))) {
      return jsonResponse({ error: "Please log in again." }, 401);
    }
  } catch (error) {
    console.error("Session check failed:", error.message);
    return jsonResponse(
      { error: "The database cannot be reached. Please try again." },
      503,
    );
  }
  return handler(request);
};
