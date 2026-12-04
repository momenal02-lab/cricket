import { getStore } from "@netlify/blobs";

const J = (o, s = 200) =>
  new Response(JSON.stringify(o), {
    status: s,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

export default async (req) => {
  const store = getStore({ name: "bijoy71", consistency: "strong" });
  const st = (await store.get("state", { type: "json" })) || { res: {}, perf: {}, cards: {}, live: {} };

  if (req.method === "GET") return J({ state: st, now: Date.now() });
  if (req.method !== "POST") return J({ error: "Method not allowed" }, 405);

  const pw = process.env.ADMIN_PASSWORD || "bijoy71";
  if (req.headers.get("x-admin") !== pw) return J({ error: "Not allowed" }, 401);

  const p = await req.json();
  for (const [k, v] of Object.entries(p.set || {})) {
    const [a, b] = k.split(".");
    if (b === undefined) {
      if (a === "teams" || a === "live") st[a] = v;
    } else if (["res", "perf", "cards", "live"].includes(a)) {
      st[a] = st[a] || {};
      st[a][b] = v;
    }
  }
  for (const k of p.del || []) {
    const [a, b] = k.split(".");
    if (b && st[a]) delete st[a][b];
  }
  await store.setJSON("state", st);
  return J({ state: st, now: Date.now() });
};

export const config = { path: "/api/state" };
