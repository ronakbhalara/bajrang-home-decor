import { after } from "next/server";
import { toWhatsAppNumber } from "@/lib/phone";
import { jsonResponse, withAdmin } from "@/lib/server/auth";
import { WhatsAppError, closeWhenIdle, sendPdf } from "@/lib/server/whatsapp";

export const maxDuration = 180;

const MAX_SIZE = 16 * 1024 * 1024;

export const POST = withAdmin(async (request) => {
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const phone = toWhatsAppNumber(form?.get("phone"));
  if (!phone) {
    return jsonResponse({ error: "Check the mobile number." }, 400);
  }
  if (!(file instanceof File) || !file.size || file.size > MAX_SIZE) {
    return jsonResponse({ error: "The PDF is missing or too big." }, 400);
  }
  const pdf = Buffer.from(await file.arrayBuffer());
  if (pdf.toString("latin1", 0, 5) !== "%PDF-") {
    return jsonResponse({ error: "Only PDF files can be sent." }, 400);
  }

  // The answer does not wait for the connection to close.
  after(() => closeWhenIdle());

  try {
    await sendPdf({
      phone,
      pdf,
      fileName: file.name.replace(/[^\w.-]/g, "-").slice(0, 100),
    });
    return jsonResponse({ sent: true });
  } catch (error) {
    if (error instanceof WhatsAppError) {
      return jsonResponse(
        { error: error.message, disconnected: error.disconnected },
        error.status,
      );
    }
    console.error("WhatsApp send failed:", error);
    return jsonResponse(
      { error: "The PDF could not be sent. Please try again." },
      500,
    );
  }
});
