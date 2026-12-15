// Firestore takes about two seconds to answer a new connection, so the admin
// profile is kept in server memory for a short time.
const CACHE_TIME = 5 * 60 * 1000;
let cached = null;

const getStringField = (document, field) =>
  document?.fields?.[field]?.stringValue || "";

const fetchAdminProfile = async () => {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const response = await fetch(
    `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/users/admin?key=${apiKey}`,
    { cache: "no-store", signal: AbortSignal.timeout(15000) },
  );

  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`Admin profile lookup failed: ${response.status}`);
  }

  const document = await response.json();
  return {
    email: getStringField(document, "email").toLowerCase(),
    role: getStringField(document, "role"),
    passwordHash: getStringField(document, "passwordHash"),
    passwordSalt: getStringField(document, "passwordSalt"),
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
