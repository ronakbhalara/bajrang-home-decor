// The browser never talks to the database itself; the server does, for the
// logged-in admin only.
export async function callApi(action, params) {
  const response = await fetch("/api/data", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, params }),
    credentials: "same-origin",
    cache: "no-store",
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    throw new Error(data?.error || "The server did not answer. Please try again.");
  }
  return data.result;
}
