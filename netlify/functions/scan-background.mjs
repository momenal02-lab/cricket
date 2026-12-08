import { getStore } from "@netlify/blobs";

async function askOpenAI(job, key) {
  const content = [
    { type: "text", text: job.prompt },
    ...job.images.map((d) => ({
      type: "image_url",
      image_url: { url: "data:image/jpeg;base64," + d },
    })),
  ];
  const r = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + key },
    body: JSON.stringify({
      model: job.kind === "squad" ? (process.env.OPENAI_SQUAD_MODEL || "gpt-4.1-mini") : (process.env.OPENAI_MODEL || "gpt-6.1-terra"),
      ...(job.kind === "squad" ? {} : { reasoning_effort: process.env.OPENAI_REASONING || "low" }),
      max_completion_tokens: 8000,
      response_format: { type: "json_object" },
      messages: [{ role: "user", content }],
    }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message || "OpenAI error " + r.status);
  return j.choices?.[0]?.message?.content || "";
}

async function askClaude(job, key) {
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
  return j.content.map((c) => c.text || "").join("");
}

export default async (req) => {
  const { id } = await req.json();
  const store = getStore({ name: "scans", consistency: "strong" });
  try {
    const job = await store.get("j-" + id, { type: "json" });
    let text;
    if (process.env.OPENAI_API_KEY) text = await askOpenAI(job, process.env.OPENAI_API_KEY);
    else if (job.kind !== "squad" && process.env.ANTHROPIC_API_KEY) text = await askClaude(job, process.env.ANTHROPIC_API_KEY);
    else throw new Error("Add OPENAI_API_KEY (or ANTHROPIC_API_KEY) in Netlify environment variables");

    const m = text.match(/\{[\s\S]*\}/);
    if (!m) throw new Error("No scorecard data found in the reply");
    await store.setJSON("r-" + id, { status: "done", result: JSON.parse(m[0]) });
  } catch (e) {
    await store.setJSON("r-" + id, { status: "error", error: String(e.message || e) });
  }
  await store.delete("j-" + id);
};
