import { getStore } from "@netlify/blobs";

function reply(body, status = 200) {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

export default async function squads(req) {
  const id = new URL(req.url).searchParams.get("team");
  if (!/^(?:[1-9]|10)$/.test(id)) return reply({ error: "Choose a confirmed team." }, 400);
  if (req.method !== "GET" && req.method !== "POST") return reply({ error: "Method not allowed." }, 405);
  if (req.method === "POST" && req.headers.get("x-admin") !== (process.env.ADMIN_PASSWORD || "bijoy71"))
    return reply({ error: "Please sign in as an admin." }, 401);

  const store = getStore({ name: "bijoy71-squads", consistency: "strong" });
  const current = await store.get(id, { type: "json" }) || { names: [], photo: "", revision: "" };
  if (req.method === "GET") return reply(current);
  const draft = await req.json().catch(() => null);
  if (!Array.isArray(draft?.names) || !draft.names.length || draft.names.length > 100 ||
      draft.names.some(name => typeof name !== "string" || !name.trim() || name.length > 160))
    return reply({ error: "Enter 1–100 player names, one per line (160 characters per name)." }, 400);
  if (draft.revision !== current.revision)
    return reply({ error: "This squad has changed. Copy your edits and reopen it to review the latest list." }, 409);
  if (draft.photo !== undefined && (typeof draft.photo !== "string" || draft.photo.length > 3200000 ||
      !/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+=*$/.test(draft.photo)))
    return reply({ error: "Choose a smaller squad photo and try again." }, 400);
  const updated = { names: draft.names.map(name => name.trim()), photo: draft.photo ?? current.photo, revision: crypto.randomUUID() };
  await store.setJSON(id, updated);
  return reply({ revision: updated.revision });
}
export const config = { path: "/api/squads" };
