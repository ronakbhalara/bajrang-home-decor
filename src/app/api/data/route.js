import { InvalidRecordError } from "@/lib/record-schema";
import { jsonResponse, withAdmin } from "@/lib/server/auth";
import { actions } from "@/lib/server/records";

// Firestore's code for an update of a document that does not exist.
const NOT_FOUND = 5;

// All bills, payments and purchases go through here: { action, params }.
export const POST = withAdmin(async (request) => {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "The request was not understood." }, 400);
  }

  const { action, params } = body || {};
  if (!Object.hasOwn(actions, action)) {
    return jsonResponse({ error: "The request was not understood." }, 400);
  }

  try {
    return jsonResponse({ result: (await actions[action](params || {})) ?? null });
  } catch (error) {
    if (error instanceof InvalidRecordError) {
      return jsonResponse({ error: error.message }, 400);
    }
    if (error?.code === NOT_FOUND) {
      return jsonResponse({ error: "This entry no longer exists." }, 404);
    }
    // Details stay in the server log.
    console.error(`Data action ${action} failed:`, error);
    return jsonResponse(
      { error: "The database did not answer. Please try again." },
      500,
    );
  }
});
