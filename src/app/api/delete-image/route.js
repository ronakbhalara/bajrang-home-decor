import { createHash } from "crypto";
import { PHOTO_PATH } from "@/lib/record-schema";
import { jsonResponse, withAdmin } from "@/lib/server/auth";

const createSignature = (params) => {
  const signatureBase = Object.entries(params)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");

  return createHash("sha1")
    .update(`${signatureBase}${process.env.CLOUDINARY_API_SECRET}`)
    .digest("hex");
};

export const POST = withAdmin(async (request) => {
  try {
    const { storagePath } = await request.json();
    // Only photos of bills, not other files of the Cloudinary account.
    if (typeof storagePath !== "string" || !PHOTO_PATH.test(storagePath)) {
      return jsonResponse({ error: "Image path is required." }, 400);
    }

    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;

    if (!cloudName || !apiKey || !apiSecret) {
      return jsonResponse(
        { error: "Cloudinary configuration is incomplete." },
        500,
      );
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const params = { public_id: storagePath, timestamp };
    const formData = new FormData();
    formData.append("public_id", storagePath);
    formData.append("api_key", apiKey);
    formData.append("timestamp", String(timestamp));
    formData.append("signature", createSignature(params));

    const deleteResponse = await fetch(
      `https://api.cloudinary.com/v1_1/${cloudName}/image/destroy`,
      {
        method: "POST",
        body: formData,
      },
    );

    if (!deleteResponse.ok) {
      return jsonResponse(
        { error: "The image could not be deleted." },
        502,
      );
    }

    return jsonResponse({ success: true }, 200);
  } catch (error) {
    console.error("Cloudinary delete error:", error);
    return jsonResponse(
      { error: "The image could not be deleted." },
      500,
    );
  }
});
