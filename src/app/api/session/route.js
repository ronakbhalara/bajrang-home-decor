import { after } from "next/server";
import {
  getAdminProfile,
  getAdminSession,
  jsonResponse,
} from "@/lib/server/auth";

export async function GET(request) {
  let session;
  try {
    session = await getAdminSession(request);
  } catch (error) {
    console.error("Session check failed:", error.message);
    return jsonResponse({ authenticated: false }, 503);
  }

  if (!session) {
    // The login page is about to be shown: have the profile ready for it.
    after(() => getAdminProfile().catch(() => {}));
    return jsonResponse({ authenticated: false }, 401);
  }

  return jsonResponse({
    authenticated: true,
    user: { email: session.email },
  });
}
