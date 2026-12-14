// Slice 3b: invented Notion for the dossiers: the Codesplosion page, Prospects and Contracts, two companies and one subject page.
// Answers POST /v1/search and GET /v1/blocks/{id}/children, and only for the invented token.
const json = (body, status = 200) => Response.json(body, { status });
const daysAgo = (n) => new Date(Date.now() - n * 86_400_000).toISOString();

const page = (id, title, parent, editedDaysAgo = 1) => ({
  object: "page",
  id,
  url: `https://www.notion.so/${id}`,
  last_edited_time: daysAgo(editedDaysAgo),
  archived: false,
  in_trash: false,
  parent: parent === null ? { type: "workspace", workspace: true } : { type: "page_id", page_id: parent },
  properties: { title: { id: "title", type: "title", title: [{ type: "text", plain_text: title }] } },
});

const PAGES = [
  page("root-codesplosion", "Codesplosion", null),
  page("grp-prospects", "Prospects", "root-codesplosion"),
  page("grp-contracts", "Contracts", "root-codesplosion"),
  page("co-northwind", "Northwind Health", "grp-prospects"),
  page("co-larkspur", "Larkspur Labs", "grp-contracts"),
  page("sub-northwind-pilot", "Pilot scope", "co-northwind", 3),
];

const para = (id, text) => ({ object: "block", id, type: "paragraph", has_children: false, paragraph: { rich_text: [{ type: "text", plain_text: text }] } });
const BLOCKS = {
  "sub-northwind-pilot": [
    para("p1", "The pilot covers intake forms for two clinics over eight weeks."),
    para("p2", "Tomas wants the hosting region confirmed before any patient data moves."),
  ],
};

async function notion(url, init) {
  if (new Headers(init?.headers).get("authorization") !== "Bearer invented-notion-token") return json({ error: "unauthorized" }, 401);
  const method = init?.method ?? "GET";
  if (method === "POST" && url.pathname === "/v1/search") return json({ object: "list", results: PAGES, has_more: false, next_cursor: null });
  const blocks = url.pathname.match(/^\/v1\/blocks\/([^/]+)\/children$/);
  if (method === "GET" && blocks) return json({ object: "list", results: BLOCKS[blocks[1]] ?? [], has_more: false, next_cursor: null });
  return json({ error: `the stub does not answer ${method} ${url.pathname}` }, 405);
}

export const hosts = { "api.notion.com": notion };
