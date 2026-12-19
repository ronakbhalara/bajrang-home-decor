import { jsonResponse, refuseOtherOrigins } from "@/lib/server/auth";
import { EXPIRED_SESSION_COOKIE } from "@/lib/session.mjs";

export async function POST(request) {
  return (
    refuseOtherOrigins(request) ||
    jsonResponse({ success: true }, 200, {
      "Set-Cookie": EXPIRED_SESSION_COOKIE,
    })
  );
}
