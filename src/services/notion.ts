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

export type NotionPage = { id: string; title: string; url: string; editedAt: string; parentId: string | null; atWorkspaceTop: boolean };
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
    atWorkspaceTop: p.parent.type === "workspace",
  };
}

const MAX_SEARCH_PAGES = 20; // 2,000 pages; a cursor that never ends can't turn into an unbounded run of requests

// Every page the connection can see, newest edit first. Stops after MAX_SEARCH_PAGES or when a cursor repeats.
async function searchPages(fetcher: Fetcher): Promise<NotionPage[]> {
  const pages: NotionPage[] = [];
  const ids = new Set<string>();
  const cursors = new Set<string>();
  let cursor: string | null = null;
  for (let request = 0; request < MAX_SEARCH_PAGES; request++) {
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
      if (!page || ids.has(page.id)) continue; // pagination can repeat a page
      ids.add(page.id);
      pages.push(page);
    }
    cursor = parsed.data.has_more ? parsed.data.next_cursor : null;
    if (!cursor || cursors.has(cursor)) break;
    cursors.add(cursor);
  }
  return pages;
}

// The Codesplosion page, its Prospects and Contracts pages, and the company pages directly under them. The stage is the
// title of a company's parent. Everything else is ignored.
export async function loadNotionTree(fetcher: Fetcher = politeFetch): Promise<NotionTree> {
  const pages = await searchPages(fetcher);
  // Exactly one top-level page with the root's title, so a shared page elsewhere can't stand in for it.
  const roots = pages.filter((p) => p.title === NOTION.root && p.atWorkspaceTop);
  if (roots.length === 0) throw new NotionError(`Notion has no page called ${NOTION.root} at the top of the workspace shared with the connection.`);
  if (roots.length > 1) throw new NotionError(`Notion has more than one top-level page called ${NOTION.root}. Rename or unshare the extra ones.`);
  const root = roots[0];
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

// One page's text, one block per line. `truncated` is true when the text may be incomplete: the page passed MAX_BLOCKS,
// a cursor repeated, or Notion said there was more but sent nothing. Input is never silently truncated, so callers see it.
export type PageText = { text: string; truncated: boolean };

export async function readPageText(pageId: string, fetcher: Fetcher = politeFetch): Promise<PageText> {
  const lines: string[] = [];
  let seen = 0;
  let truncated = false;
  async function walk(blockId: string, depth: number): Promise<void> {
    const cursors = new Set<string>();
    let cursor: string | null = null;
    do {
      const query = new URLSearchParams({ page_size: "100", ...(cursor ? { start_cursor: cursor } : {}) });
      const parsed = BlocksResponse.safeParse(await call(fetcher, `${NOTION.api}/blocks/${blockId}/children?${query}`));
      if (!parsed.success) throw new NotionError("Notion sent a reply the app couldn't read.");
      for (const block of parsed.data.results) {
        if (++seen > MAX_BLOCKS) {
          truncated = true;
          return;
        }
        const text = blockText(block);
        if (text) lines.push(text);
        if (block.has_children && block.type !== "child_page" && block.type !== "child_database" && depth < MAX_DEPTH) await walk(block.id, depth + 1);
        if (truncated) return;
      }
      cursor = parsed.data.has_more ? parsed.data.next_cursor : null;
      if (cursor && (cursors.has(cursor) || parsed.data.results.length === 0)) {
        truncated = true;
        return;
      }
      if (cursor) cursors.add(cursor);
    } while (cursor);
  }
  await walk(pageId, 0);
  return { text: lines.join("\n"), truncated };
}

// `truncated` carries readPageText's flag, so the brief's caller knows this page's text isn't complete.
export type SubjectText = { sourceId: `page:${string}`; title: string; url: string; editedAt: string; text: string; truncated: boolean };

// The brief's Notion input: each recent subject page of the company, as plain text. Blocks are read one request at a time,
// which keeps well under Notion's rate limit; empty pages are left out.
export async function readSubjectTexts(tree: NotionTree, companyId: string, now: Date, fetcher: Fetcher = politeFetch): Promise<SubjectText[]> {
  const out: SubjectText[] = [];
  for (const page of recentSubjectPages(tree, companyId, now)) {
    const { text, truncated } = await readPageText(page.id, fetcher);
    if (text) out.push({ sourceId: `page:${page.id}`, title: page.title, url: page.url, editedAt: page.editedAt, text, truncated });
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
// Second-level labels that form a two-level public suffix under a country code: co.uk, com.au, co.jp, ne.jp.
const SECOND_LEVEL = new Set(["co", "com", "org", "net", "ac", "gov", "edu", "ne", "or"]);
const isPersonal = (domain: string) => (PERSONAL_DOMAINS as readonly string[]).includes(domain);

// The registrable domain, the owner's label plus its public suffix: "mail.acme-health.co.uk" gives "acme-health.co.uk".
// Subdomain labels are whatever the owner chose, so only the registrable domain names the owner. Null for a single label.
export function registrableDomain(domain: string): string | null {
  const labels = domain.split(".").filter(Boolean);
  if (labels.length < 2) return null;
  const suffix = [labels.pop() as string];
  if (suffix[0].length === 2 && labels.length > 1 && SECOND_LEVEL.has(labels[labels.length - 1])) suffix.unshift(labels.pop() as string);
  return [labels[labels.length - 1], ...suffix].join(".");
}

// The registrable label, the one just before the public suffix: "mail.acme-health.co.uk" gives "acme-health". Only this label
// names the owner: "fernhilldental.attacker.example" belongs to "attacker".
const registrableLabel = (domain: string): string | null => registrableDomain(domain)?.split(".")[0] ?? null;

// The company for a meeting's attendees: the override file first, then a name match against the domain, and never a
// personal domain. A Contract wins over a Prospect that shares the name. Attendees are tried in order.
export function matchCompany(companies: NotionCompany[], attendeeEmails: string[], overrides: DomainOverrides = {}): NotionCompany | null {
  const byPreference = [...companies].sort((a, b) => Number(b.stage === "CONTRACT") - Number(a.stage === "CONTRACT"));
  for (const domain of attendeeEmails.map(emailDomain).filter((d) => d.includes(".") && !isPersonal(d))) {
    const override = Object.entries(overrides).find(([d]) => domain === d || domain.endsWith(`.${d}`));
    const overridden = override && byPreference.find((c) => c.name === override[1]);
    if (overridden) return overridden;
    const label = registrableLabel(domain);
    const named = label === null ? undefined : byPreference.find((c) => squash(c.name) !== "" && squash(c.name) === squash(label));
    if (named) return named;
  }
  return null;
}
