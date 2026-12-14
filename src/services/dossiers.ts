// Today's dossiers: each timed meeting with another attendee, with its attendees, email threads, company, website, news and brief.
// Page load reads the facts live (Notion, website and news may come from a same-day cache) and shows the stored brief or "pending".
// Refresh reads everything fresh and writes the briefs through the AI gateway.
import { z } from "zod";
import { DOSSIER } from "../config/dossier.ts";
import { Attendee, type Dossier } from "../contracts/views.ts";
import { BriefStatement } from "../contracts/ai.ts";
import type { CalendarClient, RawEvent } from "../contracts/calendar-client.ts";
import type { GmailThreadsClient, RawThread } from "../contracts/gmail-client.ts";
import { dayKey } from "../lib/dates.ts";
import type { Db } from "../lib/db.ts";
import { politeFetch } from "../lib/fetch.ts";
import { hashInput, type AiClient } from "../lib/ai/gateway.ts";
import { runBrief } from "../lib/ai/brief.ts";
import { BRIEF_PROMPT_VERSION, BRIEF_SYSTEM, renderBriefInput, type BriefInput, type BriefSource } from "../lib/ai/prompts/brief.ts";
import { googleMessage } from "../lib/google/errors.ts";
import { getCalendarClient, getGmailThreadsClient } from "../lib/google/index.ts";
import type { Section, SourceFailure } from "../lib/view-types.ts";
import { readCompanyNews, readWebsiteDescription, registrableDomain, type NewsResult, type WebsiteResult } from "./company-web.ts";
import {
  loadDomainOverrides, loadNotionTree, matchCompany, NotionError, readSubjectTexts,
  type DomainOverrides, type Fetcher, type NotionCompany, type NotionTree,
} from "./notion.ts";

export const DOSSIER_SOURCES = { calendar: "Google Calendar", gmail: "Gmail", notion: "Notion", website: "Company website", news: "Company news" } as const;

type BriefView = Dossier["brief"];
type Company = NonNullable<Dossier["company"]>;
type TruncatedPage = Dossier["truncatedPages"][number];

const FAILED: BriefView = { state: "failed", message: "Couldn't write the brief." };
const EMPTY: BriefView = { state: "empty", message: "No notes or email to brief from yet." };
const BUDGET: BriefView = { state: "budget", message: "Weekly AI budget reached. Briefs return Monday." };

// Outcomes that would only repeat on the same input. A budget refusal or an API error may succeed on a later refresh.
const PERMANENT_FAILURES = ["SCHEMA_FAIL", "QUOTE_FAIL", "REFUSAL", "MAX_TOKENS"] as const;

// ── Same-day cache ─────────────────────────────────────────

type Cache = Map<string, { day: string; value: unknown }>;
const sharedCache: Cache = new Map();

// A value read earlier today, unless `fresh` asks for a new read. A load that throws is never cached.
async function memo<T>(cache: Cache, key: string, day: string, fresh: boolean, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (!fresh && hit && hit.day === day) return hit.value as T;
  const value = await load();
  cache.set(key, { day, value });
  return value;
}

// ── Dependencies ───────────────────────────────────────────

// Everything a dossier reads from outside, replaceable in tests. Defaults are the real clients.
export type DossierDeps = {
  calendar?: CalendarClient;
  threads?: GmailThreadsClient;
  fetcher?: Fetcher; // Notion, company sites and news
  ai?: AiClient;
  overrides?: DomainOverrides; // default: private/company-domains.json
  cache?: Cache;
};

// ── Which events get a dossier ─────────────────────────────

const isResource = (email: string) => email.toLowerCase().endsWith("@resource.calendar.google.com");

// The other attendees of a timed meeting Liana hasn't declined, or null when the event gets no dossier.
export function otherAttendees(event: RawEvent): z.infer<typeof Attendee>[] | null {
  if (event.allDay) return null;
  if (event.attendees.some((a) => a.self && a.response === "declined")) return null;
  const seen = new Set<string>();
  const others: z.infer<typeof Attendee>[] = [];
  for (const a of event.attendees) {
    const key = a.email.toLowerCase();
    if (a.self || isResource(a.email) || seen.has(key)) continue;
    const parsed = Attendee.safeParse({ name: a.name, email: a.email });
    if (!parsed.success) continue;
    seen.add(key);
    others.push(parsed.data);
  }
  return others.length > 0 ? others : null;
}

// ── Facts ──────────────────────────────────────────────────

type Facts = {
  event: RawEvent;
  attendees: z.infer<typeof Attendee>[];
  threads: RawThread[];
  threadWindowDays: Dossier["threadWindowDays"];
  company: Company | null;
  companyId: string | null;
};

type Run = {
  db: Db;
  now: Date;
  day: string;
  fresh: boolean;
  calendar: CalendarClient;
  threads: GmailThreadsClient;
  fetcher: Fetcher;
  ai?: AiClient;
  cache: Cache;
  failures: Map<string, string>; // source name to its plain message
  tree: () => Promise<{ tree: NotionTree; overrides: DomainOverrides } | null>;
};

const fail = (run: Run, source: string, message: string) => void (run.failures.has(source) || run.failures.set(source, message));
const domainOf = (email: string) => email.slice(email.lastIndexOf("@") + 1);

function newRun(db: Db, now: Date, fresh: boolean, deps: DossierDeps): Run {
  const fetcher = deps.fetcher ?? politeFetch;
  const cache = deps.cache ?? sharedCache;
  const day = dayKey(now);
  let treeRead: Promise<{ tree: NotionTree; overrides: DomainOverrides } | null> | undefined;
  const run: Run = {
    db, now, day, fresh, fetcher, cache, ai: deps.ai,
    calendar: deps.calendar ?? getCalendarClient(),
    threads: deps.threads ?? getGmailThreadsClient(),
    failures: new Map(),
    tree: () =>
      (treeRead ??= (async () => {
        try {
          const overrides = deps.overrides ?? loadDomainOverrides();
          const tree = await memo(cache, "notion-tree", day, fresh, () => loadNotionTree(fetcher));
          return { tree, overrides };
        } catch (err) {
          fail(run, DOSSIER_SOURCES.notion, err instanceof NotionError ? err.message : "Notion didn't load. Refresh to try again.");
          return null;
        }
      })()),
  };
  return run;
}

// Threads from the last 30 days, then 90, then 365, stopping at the first window that has any.
async function findThreads(run: Run, addresses: string[]): Promise<{ threads: RawThread[]; window: Facts["threadWindowDays"] }> {
  try {
    for (const days of DOSSIER.threadWindowsDays) {
      const found = await run.threads.searchThreads({ addresses, newerThanDays: days, max: DOSSIER.threads });
      if (found.length > 0) return { threads: found.slice(0, DOSSIER.threads), window: days };
    }
  } catch (err) {
    fail(run, DOSSIER_SOURCES.gmail, googleMessage(err, "Gmail didn't load. Refresh to try again."));
  }
  return { threads: [], window: null };
}

async function findCompany(run: Run, emails: string[]): Promise<{ company: Company | null; companyId: string | null }> {
  const loaded = await run.tree();
  if (!loaded) return { company: null, companyId: null };
  const { tree, overrides } = loaded;
  const matched: NotionCompany | null = matchCompany(tree.companies, emails, overrides);
  if (!matched) return { company: null, companyId: null };
  // The website belongs to the attendee whose address matched.
  const viaEmail = emails.find((e) => matchCompany(tree.companies, [e], overrides)?.id === matched.id);
  const domain = viaEmail ? registrableDomain(domainOf(viaEmail)) : null;
  const [web, news] = await Promise.all([
    domain
      ? memo<WebsiteResult>(run.cache, `web:${domain}`, run.day, run.fresh, () => readWebsiteDescription(domain, run.fetcher))
      : Promise.resolve<WebsiteResult>({ description: null, failed: false }),
    memo<NewsResult>(run.cache, `news:${matched.name}`, run.day, run.fresh, () => readCompanyNews(matched.name, run.fetcher)),
  ]);
  if (web.failed) fail(run, DOSSIER_SOURCES.website, "A company website didn't load. Refresh to try again.");
  if (news.failed) fail(run, DOSSIER_SOURCES.news, "Company news didn't load. Refresh to try again.");
  return {
    companyId: matched.id,
    company: {
      name: matched.name,
      notionUrl: matched.notionUrl,
      stage: matched.stage,
      website: domain ? { url: `https://${domain}`, description: web.description } : null,
      news: news.items,
    },
  };
}

async function collectFacts(run: Run, event: RawEvent, attendees: z.infer<typeof Attendee>[]): Promise<Facts> {
  const emails = attendees.map((a) => a.email);
  const [{ threads, window }, { company, companyId }] = await Promise.all([findThreads(run, emails), findCompany(run, emails)]);
  return { event, attendees, threads, threadWindowDays: window, company, companyId };
}

// ── The brief ──────────────────────────────────────────────

// Statements are stored as the model saw them, with < and > escaped. They are shown as written.
const unescapeAngles = (text: string) => text.replaceAll("&lt;", "<").replaceAll("&gt;", ">");

async function storedBrief(db: Db, eventId: string, day: string): Promise<BriefView> {
  const row = await db.brief.findFirst({ where: { calendarEventId: eventId, date: day }, orderBy: { createdAt: "desc" } });
  const statements = row ? z.array(BriefStatement).min(1).max(4).safeParse(row.statements) : null;
  if (!statements?.success) return { state: "pending" };
  return { state: "ready", statements: statements.data.map((s) => ({ text: unescapeAngles(s.text) })) };
}

type BriefRead = { view: BriefView; truncated: TruncatedPage[] };

// The brief for one meeting: reads its notes and email, then reuses a stored brief, refuses a repeat failure, or calls the gateway.
async function writeBrief(run: Run, facts: Facts): Promise<BriefRead> {
  const { db, now, day } = run;
  const sources: (BriefSource & { at: number })[] = [];
  const truncated: TruncatedPage[] = [];
  try {
    const loaded = facts.companyId ? await run.tree() : null;
    if (facts.companyId && !loaded) return { view: FAILED, truncated }; // the Notion failure is already named
    if (loaded && facts.companyId) {
      for (const page of await readSubjectTexts(loaded.tree, facts.companyId, now, run.fetcher)) {
        sources.push({ id: page.sourceId, text: page.text, at: Date.parse(page.editedAt) });
        if (page.truncated) truncated.push({ title: page.title, url: page.url });
      }
    }
  } catch (err) {
    fail(run, DOSSIER_SOURCES.notion, err instanceof NotionError ? err.message : "Notion didn't load. Refresh to try again.");
    return { view: FAILED, truncated };
  }
  try {
    for (const thread of facts.threads) {
      const { text } = await run.threads.readThreadText(thread.threadId);
      const id = `email:${thread.threadId}`;
      if (text.trim() && /^email:[A-Za-z0-9-]+$/.test(id)) sources.push({ id: id as BriefSource["id"], text, at: Date.parse(thread.date) });
    }
  } catch (err) {
    fail(run, DOSSIER_SOURCES.gmail, googleMessage(err, "Gmail didn't load. Refresh to try again."));
    return { view: FAILED, truncated };
  }
  if (sources.length === 0) return { view: EMPTY, truncated };

  const input: BriefInput = {
    meetingTitle: facts.event.title,
    companyName: facts.company?.name ?? null,
    sources: sources.sort((a, b) => b.at - a.at).map(({ id, text }) => ({ id, text })),
  };
  const inputHash = hashInput("DOSSIER_BRIEF", BRIEF_PROMPT_VERSION, BRIEF_SYSTEM, renderBriefInput(input));

  const stored = await db.brief.findUnique({ where: { inputHash } });
  const reused = stored ? z.array(BriefStatement).min(1).max(4).safeParse(stored.statements) : null;
  if (reused?.success) return { view: { state: "ready", statements: reused.data.map((s) => ({ text: unescapeAngles(s.text) })) }, truncated };

  if (await db.aiCall.findFirst({ where: { inputHash, outcome: { in: [...PERMANENT_FAILURES] } }, select: { id: true } })) return { view: FAILED, truncated };

  const result = await runBrief(db, now, input, { client: run.ai });
  if (!result.ok) return { view: result.outcome === "BUDGET_REFUSED" ? BUDGET : FAILED, truncated };
  await db.brief.upsert({
    where: { inputHash },
    create: { inputHash, calendarEventId: facts.event.id, date: day, statements: result.data.statements, aiCallId: result.aiCallId },
    update: {},
  });
  return { view: { state: "ready", statements: result.data.statements.map((s) => ({ text: unescapeAngles(s.text) })) }, truncated };
}

// ── The section ────────────────────────────────────────────

async function build(run: Run, writeBriefs: boolean): Promise<Section<"dossiers">> {
  const { db, now, day } = run;
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const to = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  let events: RawEvent[] = [];
  try {
    events = await run.calendar.listEvents({ from, to });
  } catch (err) {
    fail(run, DOSSIER_SOURCES.calendar, googleMessage(err, "Google Calendar didn't load. Refresh to try again."));
  }
  const meetings = events.flatMap((event) => {
    const attendees = otherAttendees(event);
    return attendees ? [{ event, attendees }] : [];
  });

  const dossiers = await Promise.all(
    meetings.map(async ({ event, attendees }): Promise<Dossier> => {
      const facts = await collectFacts(run, event, attendees);
      let brief: BriefView;
      let truncatedPages: TruncatedPage[];
      if (writeBriefs) {
        const read = await writeBrief(run, facts);
        brief = read.view;
        truncatedPages = read.truncated;
        run.cache.set(`truncated:${event.id}`, { day, value: truncatedPages });
        await db.dossier.upsert({
          where: { calendarEventId_date: { calendarEventId: event.id, date: day } },
          create: { calendarEventId: event.id, date: day, title: event.title, startsAt: new Date(event.startsAt), factsReadyAt: now },
          update: { title: event.title, startsAt: new Date(event.startsAt), factsReadyAt: now },
        });
      } else {
        brief = await storedBrief(db, event.id, day);
        const seen = run.cache.get(`truncated:${event.id}`);
        truncatedPages = seen && seen.day === day ? (seen.value as TruncatedPage[]) : [];
      }
      return {
        calendarEventId: event.id,
        title: event.title,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        attendees: facts.attendees,
        threads: facts.threads,
        threadWindowDays: facts.threadWindowDays,
        company: facts.company,
        brief,
        truncatedPages,
      };
    }),
  );

  const failures: SourceFailure[] = [...run.failures].map(([source, message]) => ({ source, message }));
  return { data: dossiers, status: { scope: "DOSSIERS", refreshedAt: failures.length ? null : now.toISOString(), failures } };
}

// Page load: the facts read live, the brief as stored.
export async function getDossiersSection(db: Db, now: Date, deps: DossierDeps = {}): Promise<Section<"dossiers">> {
  return build(newRun(db, now, false, deps), false);
}

// Reads in flight, per database, so a page load and a Refresh click that overlap share one run and never write a brief twice.
const inflight = new WeakMap<Db, Promise<Section<"dossiers">>>();

// Refresh: every fact read fresh, every brief reused, refused or written.
export function refreshDossiersWith(db: Db, now: Date, deps: DossierDeps = {}): Promise<Section<"dossiers">> {
  const running = inflight.get(db);
  if (running) return running;
  const started = build(newRun(db, now, true, deps), true).finally(() => {
    if (inflight.get(db) === started) inflight.delete(db);
  });
  inflight.set(db, started);
  return started;
}

export function refreshDossiers(db: Db, now: Date): Promise<Section<"dossiers">> {
  return refreshDossiersWith(db, now);
}
