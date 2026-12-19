import { createHash } from "crypto";
import { jsonResponse, withAdmin } from "@/lib/server/auth";

const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
const maxSize = 10 * 1024 * 1024;

// The type a browser reports can be made up; the first bytes of the file tell.
const isImage = async (file) => {
  const bytes = Buffer.from(await file.slice(0, 12).arrayBuffer());
  return (
    bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ||
    bytes.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) ||
    (bytes.toString("latin1", 0, 4) === "RIFF" &&
      bytes.toString("latin1", 8, 12) === "WEBP")
  );
};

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
    const formData = await request.formData();
    const file = formData.get("file");
    const estimateId = formData.get("estimateId");

    if (!(file instanceof File)) {
      return jsonResponse({ error: "An image file is required." }, 400);
    }

    // It becomes part of the folder name.
    if (typeof estimateId !== "string" || !/^[\w-]{1,64}$/.test(estimateId)) {
      return jsonResponse({ error: "The bill is not valid." }, 400);
    }

    if (!allowedTypes.includes(file.type) || !(await isImage(file))) {
      return jsonResponse(
        { error: "Only JPG, JPEG, PNG and WEBP images are supported." },
        400,
      );
    }

    if (file.size > maxSize) {
      return jsonResponse({ error: "The image exceeds 10 MB." }, 400);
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
    const folder = `estimates/admin/${estimateId}`;
    const params = { folder, timestamp };
    const uploadForm = new FormData();
    uploadForm.append("file", file);
    uploadForm.append("api_key", apiKey);
    uploadForm.append("timestamp", String(timestamp));
    uploadForm.append("folder", folder);
    uploadForm.append("signature", createSignature(params));

    const uploadResponse = await fetch(
      `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
      {
        method: "POST",
        body: uploadForm,
      },
    );

    if (!uploadResponse.ok) {
      return jsonResponse(
        { error: "The image could not be uploaded." },
        502,
      );
    }

    const uploaded = await uploadResponse.json();

    return jsonResponse(
      {
        imageUrl: uploaded.secure_url,
        storagePath: uploaded.public_id,
      },
      200,
    );
  } catch (error) {
    console.error("Cloudinary upload error:", error);
    return jsonResponse(
      { error: "The image could not be uploaded." },
      500,
    );
  }
});
