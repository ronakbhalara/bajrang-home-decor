import { verifyPassword } from "@/lib/password.mjs";
import {
  getAdminProfile,
  getCredentialId,
  jsonResponse,
  refuseOtherOrigins,
} from "@/lib/server/auth";
import { clearLoginAttempts, startLoginAttempt } from "@/lib/server/login-limit";
import { createSessionCookie } from "@/lib/session.mjs";

export async function POST(request) {
  const refused = refuseOtherOrigins(request);
  if (refused) return refused;

  let email;
  let password;
  try {
    ({ email, password } = await request.json());
  } catch {
    // Reported below.
  }
  if (
    typeof email !== "string" ||
    typeof password !== "string" ||
    !email.trim() ||
    !password ||
    email.length > 320 ||
    password.length > 1000
  ) {
    return jsonResponse({ error: "Email and password are required." }, 400);
  }

  const normalizedEmail = email.trim().toLowerCase();
  // The password is checked for a wrong email too, so the time the answer
  // takes does not tell which of the two was wrong.
  const isValidLogin = (profile) => {
    const isPasswordValid = verifyPassword(
      password,
      profile?.passwordHash,
      profile?.passwordSalt,
    );
    return (
      isPasswordValid &&
      profile.email === normalizedEmail &&
      profile.role === "admin"
    );
  };

  try {
    if (!(await startLoginAttempt(request))) {
      return jsonResponse(
        { error: "Too many wrong attempts. Please try again in 15 minutes." },
        429,
      );
    }

    let { profile, isCached } = await getAdminProfile();
    let isValid = isValidLogin(profile);
    if (!isValid && isCached) {
      // The password may have been changed since the profile was loaded.
      ({ profile } = await getAdminProfile({ refresh: true }));
      isValid = isValidLogin(profile);
    }
    if (!isValid) {
      return jsonResponse(
        { error: "The email or password is incorrect." },
        401,
      );
    }

    await clearLoginAttempts(request);
    return jsonResponse({ success: true }, 200, {
      "Set-Cookie": createSessionCookie(
        normalizedEmail,
        getCredentialId(profile),
      ),
    });
  } catch (error) {
    console.error("Login failed:", error.message);
    return jsonResponse(
      { error: "Login is temporarily unavailable. Please try again." },
      503,
    );
  }
}
