import { getAdminProfile } from "@/lib/admin-profile";
import { verifyPassword } from "@/lib/password.mjs";
import { createSessionToken } from "@/lib/session.mjs";

const jsonResponse = (body, status, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });

export async function POST(request) {
  try {
    const { email, password } = await request.json();

    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      !email.trim() ||
      !password
    ) {
      return jsonResponse(
        { error: "Email and password are required." },
        400,
      );
    }

    if (
      !process.env.NEXT_PUBLIC_FIREBASE_API_KEY ||
      !process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID
    ) {
      return jsonResponse(
        { error: "Firebase configuration is incomplete." },
        500,
      );
    }

    const normalizedEmail = email.trim().toLowerCase();
    const isValidLogin = (profile) =>
      profile?.email === normalizedEmail &&
      profile.role === "admin" &&
      verifyPassword(password, profile.passwordHash, profile.passwordSalt);

    let valid;
    try {
      const { profile, isCached } = await getAdminProfile();
      valid = isValidLogin(profile);
      if (!valid && isCached) {
        // The password may have been changed since the profile was loaded.
        valid = isValidLogin(
          (await getAdminProfile({ refresh: true })).profile,
        );
      }
    } catch (error) {
      console.error(error);
      return jsonResponse(
        { error: "Login is temporarily unavailable. Please try again." },
        502,
      );
    }

    if (!valid) {
      return jsonResponse(
        { error: "The email or password is incorrect." },
        401,
      );
    }

    const sessionToken = createSessionToken(normalizedEmail);
    const cookie = [
      `admin_session=${sessionToken}`,
      "HttpOnly",
      "SameSite=Lax",
      "Path=/",
      "Max-Age=604800",
      process.env.NODE_ENV === "production" ? "Secure" : "",
    ]
      .filter(Boolean)
      .join("; ");

    return jsonResponse({ success: true }, 200, {
      "Set-Cookie": cookie,
    });
  } catch (error) {
    console.error("Login API error:", error);
    return jsonResponse(
      { error: "Unable to process the login request." },
      500,
    );
  }
}
