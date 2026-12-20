import { jsonResponse, withAdmin } from "@/lib/server/auth";
import { WhatsAppError, unlinkPhone } from "@/lib/server/whatsapp";
import { readStatus } from "@/lib/server/whatsapp-store";

export const maxDuration = 180;

export const GET = withAdmin(async () => {
  try {
    return jsonResponse(await readStatus());
  } catch (error) {
    console.error("WhatsApp status failed:", error.message);
    return jsonResponse({ error: "The database did not answer." }, 503);
  }
});

export const DELETE = withAdmin(async (request) => {
  try {
    const force = new URL(request.url).searchParams.get("force") === "1";
    return jsonResponse({ removedFromPhone: await unlinkPhone({ force }) });
  } catch (error) {
    if (error instanceof WhatsAppError) {
      return jsonResponse({ error: error.message, canForce: true }, 502);
    }
    console.error("WhatsApp unlinking failed:", error.message);
    return jsonResponse(
      { error: "WhatsApp could not be disconnected. Please try again." },
      503,
    );
  }
});
