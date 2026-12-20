import {
  checkLogin,
  getCredentialId,
  jsonResponse,
  readLogin,
  refuseOtherOrigins,
} from "@/lib/server/auth";
import { clearLoginAttempts, startLoginAttempt } from "@/lib/server/login-limit";
import { createSessionCookie } from "@/lib/session.mjs";

export async function POST(request) {
  const refused = refuseOtherOrigins(request);
  if (refused) return refused;

  const login = readLogin(await request.json().catch(() => null));
  if (!login) {
    return jsonResponse({ error: "Email and password are required." }, 400);
  }

  try {
    if (!(await startLoginAttempt(request))) {
      return jsonResponse(
        { error: "Too many wrong attempts. Please try again in 15 minutes." },
        429,
      );
    }

    const profile = await checkLogin(login);
    if (!profile) {
      return jsonResponse(
        { error: "The email or password is incorrect." },
        401,
      );
    }

    await clearLoginAttempts(request);
    return jsonResponse({ success: true }, 200, {
      "Set-Cookie": createSessionCookie(login.email, getCredentialId(profile)),
    });
  } catch (error) {
    console.error("Login failed:", error.message);
    return jsonResponse(
      { error: "Login is temporarily unavailable. Please try again." },
      503,
    );
  }
}
