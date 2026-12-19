import "server-only";
import { createHash } from "crypto";
import { getSessionFromRequest } from "@/lib/session.mjs";
import { getDb } from "@/lib/server/db";

// Reading the profile for every request would be slow. A changed password ends
// the old sessions after at most this time.
const CACHE_TIME = 60 * 1000;
let cached = null;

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

export async function getAdminSession(request) {
  const session = getSessionFromRequest(request);
  if (!session) return null;

  const isValid = (profile) =>
    profile?.role === "admin" &&
    profile.email === session.email &&
    getCredentialId(profile) === session.credentialId;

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
