import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  isEmail,
} from "@/lib/login-rules.mjs";
import {
  checkLogin,
  jsonResponse,
  readLogin,
  refuseOtherOrigins,
  saveLogin,
} from "@/lib/server/auth";
import { clearLoginAttempts, startLoginAttempt } from "@/lib/server/login-limit";

// Changes the admin's email, password or both. It is used on the login page, so
// the current ones are asked for and wrong attempts count as for a login.
export async function POST(request) {
  const refused = refuseOtherOrigins(request);
  if (refused) return refused;

  const body = await request.json().catch(() => null);
  const login = readLogin(body);
  if (!login) {
    return jsonResponse(
      { error: "The current email and password are required." },
      400,
    );
  }

  const { newEmail = "", newPassword = "" } = body;
  if (typeof newEmail !== "string" || typeof newPassword !== "string") {
    return jsonResponse({ error: "The request was not understood." }, 400);
  }
  const email = newEmail.trim().toLowerCase();
  if (!email && !newPassword) {
    return jsonResponse({ error: "Enter a new email or a new password." }, 400);
  }
  if (email && !isEmail(email)) {
    return jsonResponse({ error: "The new email address is not valid." }, 400);
  }
  if (
    newPassword &&
    (newPassword.length < MIN_PASSWORD_LENGTH ||
      newPassword.length > MAX_PASSWORD_LENGTH)
  ) {
    return jsonResponse(
      {
        error: `The new password needs at least ${MIN_PASSWORD_LENGTH} characters.`,
      },
      400,
    );
  }

  try {
    if (!(await startLoginAttempt(request))) {
      return jsonResponse(
        { error: "Too many wrong attempts. Please try again in 15 minutes." },
        429,
      );
    }
    // Never with a remembered profile: an old password must not work here.
    if (!(await checkLogin(login, { refresh: true }))) {
      return jsonResponse(
        { error: "The current email or password is incorrect." },
        401,
      );
    }

    await saveLogin({ email: email || login.email, password: newPassword });
  } catch (error) {
    console.error("Changing the login failed:", error.message);
    return jsonResponse(
      { error: "The login could not be changed. Please try again." },
      503,
    );
  }

  // The change is saved by now, so a failure here must not be reported as one.
  await clearLoginAttempts(request).catch(() => {});
  return jsonResponse({ email: email || login.email });
}
