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
  const id = crypto.randomUUID();
  await store.setJSON("j-" + id, { prompt: b.prompt, images: b.images });
  await store.setJSON("r-" + id, { status: "pending" });
  await fetch(new URL("/.netlify/functions/scan-background", req.url), {
    method: "POST",
    body: JSON.stringify({ id }),
  });
  return J({ id });
};

export const config = { path: "/api/scan" };
