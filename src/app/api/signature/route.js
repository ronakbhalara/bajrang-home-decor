import { getSessionFromRequest } from "@/lib/session.mjs";
import { signatureImage } from "@/lib/signature-image";

// The signature is not in the public folder, so only a logged-in user gets it.
export async function GET(request) {
  if (!getSessionFromRequest(request)) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }

  return new Response(Buffer.from(signatureImage, "base64"), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "private, max-age=86400",
    },
  });
}
