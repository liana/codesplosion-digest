// Notion, read only: the companies under Prospects and Contracts, a company's recent subject pages as plain text, and
// matching an attendee's email domain to a company. Every request goes through politeFetch with NOTION_TOKEN, and every page
// has to sit under the Codesplosion page, so nothing else the connection could see is ever read.
//
// Endpoints: POST /v1/search (a read; Notion offers no GET that lists pages) and GET /v1/blocks/{id}/children.
// Search is the only way to find the root page from its title, and it returns every page the connection can see with its
// parent and last-edited time, so one paginated search gives the whole tree and the 60-day filter.
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { COMPANY_DOMAIN_OVERRIDES_FILE, NOTION, PERSONAL_DOMAINS } from "../config/notion.ts";
import { politeFetch } from "../lib/fetch.ts";
import { getSecret } from "../lib/secrets.ts";
import { addDays, dayKey } from "../lib/dates.ts";
import type { Company as CompanySchema } from "../contracts/views.ts";

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

// The message is safe to show: it never includes a token or a response body.
export class NotionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotionError";
  }
}

export type NotionPage = { id: string; title: string; url: string; editedAt: string; parentId: string | null };
export type NotionCompany = Pick<z.infer<typeof CompanySchema>, "name" | "notionUrl" | "stage"> & { id: string };
export type NotionTree = { root: NotionPage; companies: NotionCompany[]; pagesByParent: Map<string, NotionPage[]> };

const RichText = z.array(z.object({ plain_text: z.string() }));
const SearchPage = z.object({
  id: z.string(),
  url: z.string(),
  last_edited_time: z.string(),
  archived: z.boolean().optional(),
  in_trash: z.boolean().optional(),
  parent: z.object({ type: z.string(), page_id: z.string().optional() }),
  properties: z.record(z.string(), z.object({ type: z.string(), title: RichText.optional() })),
});
const SearchResponse = z.object({ results: z.array(z.unknown()), has_more: z.boolean(), next_cursor: z.string().nullable() });
const Block = z.object({ id: z.string(), type: z.string(), has_children: z.boolean() }).loose();
const BlocksResponse = z.object({ results: z.array(Block), has_more: z.boolean(), next_cursor: z.string().nullable() });

async function call(fetcher: Fetcher, url: string, init: RequestInit = {}): Promise<unknown> {
  const token = getSecret(NOTION.secretKey);
  if (!token) throw new NotionError("Notion isn't connected. Add the Notion token with npm run setup:secrets.");
  let res: Response;
  try {
    res = await fetcher(url, {
      ...init,
      headers: { authorization: `Bearer ${token}`, "notion-version": NOTION.version, ...(init.body ? { "content-type": "application/json" } : {}) },
    });
  } catch {
    throw new NotionError("Notion didn't load. Refresh to try again.");
  }
  if (res.status === 401 || res.status === 403) throw new NotionError("Notion refused the token. Check the Codesplosion connection.");
  if (!res.ok) throw new NotionError("Notion didn't load. Refresh to try again.");
  try {
    return await res.json();
  } catch {
    throw new NotionError("Notion sent a reply the app couldn't read.");
  }
}

function toPage(raw: unknown): NotionPage | null {
  const parsed = SearchPage.safeParse(raw);
  if (!parsed.success || parsed.data.archived || parsed.data.in_trash) return null;
  const p = parsed.data;
  const title = Object.values(p.properties).find((prop) => prop.type === "title");
  if (!title) return null;
  return {
    id: p.id,
    title: (title.title ?? []).map((t) => t.plain_text).join("").trim(),
    url: p.url,
    editedAt: p.last_edited_time,
    parentId: p.parent.type === "page_id" ? (p.parent.page_id ?? null) : null,
  };
}

// Every page the connection can see, newest edit first.
async function searchPages(fetcher: Fetcher): Promise<NotionPage[]> {
  const pages: NotionPage[] = [];
  let cursor: string | null = null;
  do {
    const body = {
      filter: { property: "object", value: "page" },
      sort: { direction: "descending", timestamp: "last_edited_time" },
      page_size: 100,
      ...(cursor ? { start_cursor: cursor } : {}),
    };
    const parsed = SearchResponse.safeParse(await call(fetcher, `${NOTION.api}/search`, { method: "POST", body: JSON.stringify(body) }));
    if (!parsed.success) throw new NotionError("Notion sent a reply the app couldn't read.");
    for (const raw of parsed.data.results) {
      const page = toPage(raw);
      if (page) pages.push(page);
    }
    cursor = parsed.data.has_more ? parsed.data.next_cursor : null;
  } while (cursor);
  return pages;
}

// The Codesplosion page, its Prospects and Contracts pages, and the company pages directly under them. The stage is the
// title of a company's parent. Everything else is ignored.
export async function loadNotionTree(fetcher: Fetcher = politeFetch): Promise<NotionTree> {
  const pages = await searchPages(fetcher);
  const root = pages.find((p) => p.title === NOTION.root);
  if (!root) throw new NotionError(`Notion has no page called ${NOTION.root} shared with the connection.`);
  const pagesByParent = new Map<string, NotionPage[]>();
  for (const page of pages) {
    if (!page.parentId) continue;
    pagesByParent.set(page.parentId, [...(pagesByParent.get(page.parentId) ?? []), page]);
  }
  const companies: NotionCompany[] = [];
  for (const group of pagesByParent.get(root.id) ?? []) {
    const stage = (NOTION.stages as Record<string, "PROSPECT" | "CONTRACT">)[group.title];
    if (!stage) continue;
    for (const company of pagesByParent.get(group.id) ?? []) companies.push({ id: company.id, name: company.title, notionUrl: company.url, stage });
  }
  return { root, companies, pagesByParent };
}

// A company's subject pages edited in the last 60 days, newest first.
export function recentSubjectPages(tree: NotionTree, companyId: string, now: Date): NotionPage[] {
  const since = new Date(`${addDays(dayKey(now), -NOTION.subjectPageDays)}T00:00:00`).getTime();
  return (tree.pagesByParent.get(companyId) ?? [])
    .filter((p) => new Date(p.editedAt).getTime() >= since)
    .sort((a, b) => b.editedAt.localeCompare(a.editedAt));
}

// Block types whose text is a rich_text array under their own type name.
const TEXT_BLOCKS = new Set(["paragraph", "heading_1", "heading_2", "heading_3", "bulleted_list_item", "numbered_list_item", "to_do", "toggle", "quote", "callout", "code"]);
const MAX_DEPTH = 3; // nested bullets and toggles; deeper text is left out
const MAX_BLOCKS = 500; // a runaway page cannot turn into an unbounded run of requests

function blockText(block: z.infer<typeof Block>): string | null {
  if (block.type === "table_row") {
    const cells = z.object({ table_row: z.object({ cells: z.array(RichText) }) }).safeParse(block);
    return cells.success ? cells.data.table_row.cells.map((c) => c.map((t) => t.plain_text).join("")).join(" | ") : null;
  }
  if (!TEXT_BLOCKS.has(block.type)) return null;
  const rich = RichText.safeParse((block[block.type] as { rich_text?: unknown } | undefined)?.rich_text);
  const text = rich.success ? rich.data.map((t) => t.plain_text).join("") : "";
  return text.trim() ? text : null;
}

// One page's text, one block per line.
export async function readPageText(pageId: string, fetcher: Fetcher = politeFetch): Promise<string> {
  const lines: string[] = [];
  let seen = 0;
  async function walk(blockId: string, depth: number): Promise<void> {
    let cursor: string | null = null;
    do {
      const query = new URLSearchParams({ page_size: "100", ...(cursor ? { start_cursor: cursor } : {}) });
      const parsed = BlocksResponse.safeParse(await call(fetcher, `${NOTION.api}/blocks/${blockId}/children?${query}`));
      if (!parsed.success) throw new NotionError("Notion sent a reply the app couldn't read.");
      for (const block of parsed.data.results) {
        if (++seen > MAX_BLOCKS) return;
        const text = blockText(block);
        if (text) lines.push(text);
        if (block.has_children && block.type !== "child_page" && block.type !== "child_database" && depth < MAX_DEPTH) await walk(block.id, depth + 1);
      }
      cursor = parsed.data.has_more ? parsed.data.next_cursor : null;
    } while (cursor && seen <= MAX_BLOCKS);
  }
  await walk(pageId, 0);
  return lines.join("\n");
}

export type SubjectText = { sourceId: `page:${string}`; title: string; url: string; editedAt: string; text: string };

// The brief's Notion input: each recent subject page of the company, as plain text. Blocks are read one request at a time,
// which keeps well under Notion's rate limit; empty pages are left out.
export async function readSubjectTexts(tree: NotionTree, companyId: string, now: Date, fetcher: Fetcher = politeFetch): Promise<SubjectText[]> {
  const out: SubjectText[] = [];
  for (const page of recentSubjectPages(tree, companyId, now)) {
    const text = await readPageText(page.id, fetcher);
    if (text) out.push({ sourceId: `page:${page.id}`, title: page.title, url: page.url, editedAt: page.editedAt, text });
  }
  return out;
}

// ── Domain matching ────────────────────────────────────────

const Overrides = z.record(z.string(), z.string());
export type DomainOverrides = z.infer<typeof Overrides>;

// private/company-domains.json: { "domain": "Company page title" }. Missing file means no overrides.
export function loadDomainOverrides(file: string = path.join(process.cwd(), COMPANY_DOMAIN_OVERRIDES_FILE)): DomainOverrides {
  if (!existsSync(/* turbopackIgnore: true */ file)) return {};
  try {
    const parsed = Overrides.parse(JSON.parse(readFileSync(/* turbopackIgnore: true */ file, "utf8")));
    return Object.fromEntries(Object.entries(parsed).map(([domain, title]) => [domain.trim().toLowerCase(), title]));
  } catch {
    throw new NotionError(`${COMPANY_DOMAIN_OVERRIDES_FILE} isn't valid. It should look like {"example.com": "Company page title"}.`);
  }
}

const emailDomain = (email: string) => email.slice(email.lastIndexOf("@") + 1).trim().toLowerCase();
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const SECOND_LEVEL = new Set(["co", "com", "org", "net", "ac", "gov", "edu"]);
const isPersonal = (domain: string) => (PERSONAL_DOMAINS as readonly string[]).includes(domain);

// The name labels of a domain: "mail.acme-health.co.uk" gives ["mail", "acme-health"].
function nameLabels(domain: string): string[] {
  const labels = domain.split(".");
  labels.pop();
  if (labels.length > 1 && SECOND_LEVEL.has(labels[labels.length - 1])) labels.pop();
  return labels;
}

// The company for a meeting's attendees: the override file first, then a name match against the domain, and never a
// personal domain. A Contract wins over a Prospect that shares the name. Attendees are tried in order.
export function matchCompany(companies: NotionCompany[], attendeeEmails: string[], overrides: DomainOverrides = {}): NotionCompany | null {
  const byPreference = [...companies].sort((a, b) => Number(b.stage === "CONTRACT") - Number(a.stage === "CONTRACT"));
  for (const domain of attendeeEmails.map(emailDomain).filter((d) => d.includes(".") && !isPersonal(d))) {
    const override = Object.entries(overrides).find(([d]) => domain === d || domain.endsWith(`.${d}`));
    const overridden = override && byPreference.find((c) => c.name === override[1]);
    if (overridden) return overridden;
    const labels = nameLabels(domain).map(squash);
    const named = byPreference.find((c) => squash(c.name) !== "" && labels.includes(squash(c.name)));
    if (named) return named;
  }
  return null;
}
