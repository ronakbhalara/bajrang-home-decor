import { after } from "next/server";
import QRCode from "qrcode";
import { jsonResponse, withAdmin } from "@/lib/server/auth";
import { WhatsAppError, finishLinking, linkPhone } from "@/lib/server/whatsapp";
import { readStatus } from "@/lib/server/whatsapp-store";

// The QR codes of one try last almost three minutes.
export const maxDuration = 300;

// Answers with one JSON object per line while the dialog is open:
// { type: "qr", image }, { type: "scanned" }, { type: "connected", phone } or
// { type: "error", error }.
export const POST = withAdmin(async (request) => {
  try {
    if ((await readStatus()).connected) {
      return jsonResponse({ error: "WhatsApp is already connected." }, 409);
    }
  } catch (error) {
    console.error("WhatsApp status failed:", error.message);
    return jsonResponse({ error: "The database did not answer." }, 503);
  }

  const stopper = new AbortController();
  request.signal.addEventListener("abort", () => stopper.abort());

  let finish;
  after(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (message) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(message)}\n`));
        } catch {
          // The dialog was closed.
        }
      };

      try {
        const phone = await linkPhone({
          signal: stopper.signal,
          onQr: (text) =>
            QRCode.toDataURL(text, { width: 560, margin: 2 }).then(
              (image) => send({ type: "qr", image }),
              (error) => console.error("QR code failed:", error.message),
            ),
          onScanned: () => send({ type: "scanned" }),
        });
        send({ type: "connected", phone });
      } catch (error) {
        if (!(error instanceof WhatsAppError)) {
          console.error("WhatsApp linking failed:", error.message);
        }
        send({
          type: "error",
          error:
            error instanceof WhatsAppError
              ? error.message
              : "WhatsApp could not be connected. Please try again.",
        });
      }

      try {
        controller.close();
      } catch {
        // The dialog was closed.
      }
      await finishLinking();
      finish();
    },
    cancel() {
      stopper.abort();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
});
