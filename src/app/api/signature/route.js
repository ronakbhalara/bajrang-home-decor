import { withAdmin } from "@/lib/server/auth";
import { signatureImage } from "@/lib/signature-image";

// The signature is not in the public folder, so only a logged-in user gets it.
export const GET = withAdmin(async () =>
  new Response(Buffer.from(signatureImage, "base64"), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "private, max-age=86400",
    },
  }),
);
