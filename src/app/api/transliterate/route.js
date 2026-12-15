import { getSessionFromRequest } from "@/lib/session.mjs";

export async function GET(request) {
  if (!getSessionFromRequest(request)) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }

  const word = new URL(request.url).searchParams.get("word") || "";
  if (!/^[A-Za-z]{1,40}$/.test(word)) {
    return Response.json({ error: "A single word is required." }, { status: 400 });
  }

  try {
    const response = await fetch(
      `https://inputtools.google.com/request?text=${word}&itc=gu-t-i0-und&num=5&cp=0&cs=1&ie=utf-8&oe=utf-8`,
      { signal: AbortSignal.timeout(5000) },
    );
    const data = response.ok ? await response.json() : null;
    const suggestions = data?.[0] === "SUCCESS" ? data[1]?.[0]?.[1] : null;
    if (!Array.isArray(suggestions)) throw new Error("Unexpected response.");

    // Suggestions for a word do not change, so the browser can keep them.
    return Response.json(
      { suggestions },
      { headers: { "Cache-Control": "private, max-age=2592000" } },
    );
  } catch (error) {
    console.error("Transliteration error:", error);
    return Response.json(
      { error: "Suggestions are unavailable." },
      { status: 502 },
    );
  }
}
