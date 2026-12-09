import { getStore } from "@netlify/blobs";

const J = (o, s = 200) =>
  new Response(JSON.stringify(o), {
    status: s,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

// Give each rule section its own blob so a score save or another section edit
// cannot overwrite it. Section zero contains the quick facts.
async function rulesRequest(req, store) {
  if (req.method === "GET") {
    const { blobs } = await store.list({ prefix: "rule-" });
    const entries = await Promise.all(blobs.map(async ({ key }) =>
      [key.slice(5), await store.get(key, { type: "json" })]));
    return J({ rules: Object.fromEntries(entries) });
  }
  if (req.method !== "POST") return J({ error: "Method not allowed" }, 405);
  if (req.headers.get("x-admin") !== (process.env.ADMIN_PASSWORD || "bijoy71"))
    return J({ error: "Please log in again." }, 401);

  const input = await req.json().catch(() => null);
  if (!input || !Number.isInteger(input.id) || input.id < 0 || input.id > 19 ||
      typeof input.title !== "string" || !input.title.trim() || input.title.length > 200 ||
      typeof input.body !== "string" || !input.body.trim() || input.body.length > 30000)
    return J({ error: "Enter a section title and rule text within the displayed limits." }, 400);
  if (input.id === 0 && !input.body.trim().split(/\r?\n/).every(line =>
      line.split("|").length === 2 && line.split("|").every(cell => cell.trim())))
    return J({ error: "Each quick fact needs a value and a label separated by |." }, 400);
  const key = "rule-" + input.id;
  const previous = await store.get(key, { type: "json" });
  if ((previous?.revision || "") !== input.revision)
    return J({ error: "Another admin updated this section. Copy your draft and reopen the editor to review their changes." }, 409);
  const rule = { title: input.title.trim(), body: input.body.trim(), revision: crypto.randomUUID() };
  await store.setJSON(key, rule);
  return J({ rule });
}

export default async (req) => {
  const store = getStore({ name: "bijoy71", consistency: "strong" });
  if (new URL(req.url).searchParams.has("rules")) return rulesRequest(req, store);
  const st = (await store.get("state", { type: "json" })) || { res: {}, perf: {}, cards: {}, live: {} };

  if (req.method === "GET") return J({ state: st, now: Date.now() });
  if (req.method !== "POST") return J({ error: "Method not allowed" }, 405);

  const pw = process.env.ADMIN_PASSWORD || "bijoy71";
  if (req.headers.get("x-admin") !== pw) return J({ error: "Not allowed" }, 401);

  const p = await req.json();
  for (const [k, v] of Object.entries(p.set || {})) {
    const [a, b] = k.split(".");
    if (b === undefined) {
      if (a === "teams") {
        st.teams = v;
        st.draw = "dec8-photo-draw";
      } else if (a === "live") st.live = v;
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
