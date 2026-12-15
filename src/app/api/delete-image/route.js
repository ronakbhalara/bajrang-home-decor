import { createHash } from "crypto";
import { getSessionFromRequest } from "@/lib/session.mjs";

const jsonResponse = (body, status) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const createSignature = (params) => {
  const signatureBase = Object.entries(params)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");

  return createHash("sha1")
    .update(`${signatureBase}${process.env.CLOUDINARY_API_SECRET}`)
    .digest("hex");
};

export async function POST(request) {
  if (!getSessionFromRequest(request)) {
    return jsonResponse({ error: "Unauthorized." }, 401);
  }

  try {
    const { storagePath } = await request.json();
    if (typeof storagePath !== "string" || !storagePath) {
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
}
