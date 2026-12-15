import { after } from "next/server";
import { getAdminProfile } from "@/lib/admin-profile";
import { getSessionFromRequest } from "@/lib/session.mjs";

export async function GET(request) {
  const session = getSessionFromRequest(request);

  if (!session) {
    // The login page is about to be shown: have the profile ready for it.
    after(() => getAdminProfile().catch(() => {}));
    return Response.json({ authenticated: false }, { status: 401 });
  }

  return Response.json({
    authenticated: true,
    user: { email: session.email },
  });
}
