import { getStore } from "@netlify/blobs";

export default async (req) => {
  const { id } = await req.json();
  const store = getStore({ name: "scans", consistency: "strong" });
  try {
    const job = await store.get("j-" + id, { type: "json" });
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) throw new Error("ANTHROPIC_API_KEY is not set in Netlify");

    const content = [
      ...job.images.map((d) => ({
        type: "image",
        source: { type: "base64", media_type: "image/jpeg", data: d },
      })),
      { type: "text", text: job.prompt },
    ];
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
        max_tokens: 4096,
        messages: [{ role: "user", content }],
      }),
    });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error?.message || "Anthropic error " + r.status);
    const text = j.content.map((c) => c.text || "").join("");
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) throw new Error("No scorecard data found in the reply");
    await store.setJSON("r-" + id, { status: "done", result: JSON.parse(m[0]) });
  } catch (e) {
    await store.setJSON("r-" + id, { status: "error", error: String(e.message || e) });
  }
  await store.delete("j-" + id);
};
