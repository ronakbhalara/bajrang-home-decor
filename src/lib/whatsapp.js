// What the browser asks the server about the connected WhatsApp.

const readJson = async (response) => {
  const data = await response.json().catch(() => null);
  if (response.ok && data) return data;
  const error = new Error(
    data?.error || "The server did not answer. Please try again.",
  );
  error.disconnected = Boolean(data?.disconnected);
  error.canForce = Boolean(data?.canForce);
  throw error;
};

const request = async (path, options) =>
  readJson(
    await fetch(path, {
      credentials: "same-origin",
      cache: "no-store",
      ...options,
    }),
  );

export const getWhatsAppStatus = () => request("/api/whatsapp");

export const disconnectWhatsApp = ({ force = false } = {}) =>
  request(`/api/whatsapp${force ? "?force=1" : ""}`, { method: "DELETE" });

export function sendWhatsAppPdf({ blob, fileName }, phone) {
  const form = new FormData();
  form.append("file", new File([blob], fileName, { type: "application/pdf" }));
  form.append("phone", phone);
  return request("/api/whatsapp/send", { method: "POST", body: form });
}

/**
 * Starts linking a phone. `onMessage` gets { type: "qr", image } and
 * { type: "scanned" }. Resolves with the number once it is connected.
 */
export async function connectWhatsApp({ onMessage, signal }) {
  const response = await fetch("/api/whatsapp/connect", {
    method: "POST",
    credentials: "same-origin",
    signal,
  });
  if (!response.ok) return readJson(response);

  // One JSON object per line.
  const reader = response.body
    .pipeThrough(new TextDecoderStream())
    .getReader();
  let rest = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const lines = (rest + value).split("\n");
    rest = lines.pop();
    for (const line of lines) {
      const message = JSON.parse(line);
      if (message.type === "error") throw new Error(message.error);
      if (message.type === "connected") return message.phone;
      onMessage(message);
    }
  }
  throw new Error("The connection was interrupted. Please try again.");
}
