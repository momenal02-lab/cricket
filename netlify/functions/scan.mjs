import { getStore } from "@netlify/blobs";

const J = (o, s = 200) =>
  new Response(JSON.stringify(o), {
    status: s,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

export default async (req) => {
  const store = getStore({ name: "scans", consistency: "strong" });

  if (req.method === "GET") {
    const id = new URL(req.url).searchParams.get("id");
    const r = id && (await store.get("r-" + id, { type: "json" }));
    return J(r || { status: "pending" });
  }
  if (req.method !== "POST") return J({ error: "Method not allowed" }, 405);

  const pw = process.env.ADMIN_PASSWORD || "bijoy71";
  if (req.headers.get("x-admin") !== pw) return J({ error: "Not allowed" }, 401);

  const b = await req.json();
  const squad = b.kind === "squad";
  if (squad && !process.env.OPENAI_API_KEY) return J({ error: "Set OPENAI_API_KEY in Netlify to read squad photos." }, 503);
  if (squad && (!Array.isArray(b.images) || b.images.length !== 1 || typeof b.images[0] !== "string" || b.images[0].length > 3200000))
    return J({ error: "Upload one smaller squad photo." }, 400);
  const prompt = squad ? 'Transcribe only clearly readable player names from this squad list, in the original spelling, script and order. Omit numbers, roles, managers, headings and sponsors. Never identify people from faces or guess names. If this is a team directory or has no readable player names return an empty array. Return JSON {"names":["player name"]}.' : b.prompt;
  const id = crypto.randomUUID();
  await store.setJSON("j-" + id, { prompt, images: b.images, kind: squad ? "squad" : "scorecard" });
  await store.setJSON("r-" + id, { status: "pending" });
  const dispatch = await fetch(new URL("/.netlify/functions/scan-background", req.url), {
    method: "POST",
    body: JSON.stringify({ id }),
  });
  if (!dispatch.ok) {
    await store.delete("j-" + id);
    return J({ error: "Could not start the scan. Please try again." }, 502);
  }
  return J({ id });
};

export const config = { path: "/api/scan" };
