import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { tempDb } from "../../test/db.ts";
import { json, scriptedClient } from "../../test/ai-stub.ts";
import { DOSSIER } from "../config/dossier.ts";
import type { CalendarClient, RawAttendee, RawEvent } from "../contracts/calendar-client.ts";
import type { GmailThreadsClient, RawThread } from "../contracts/gmail-client.ts";
import { GoogleSignInNeeded } from "../contracts/tasks-client.ts";
import { Dossier } from "../contracts/views.ts";
import { GoogleError } from "../lib/google/errors.ts";
import { getDossiersSection, otherAttendees, refreshDossiersWith, type DossierDeps } from "./dossiers.ts";

const SECRETS = path.join(import.meta.dirname, "..", "..", "test", "fixtures", "stub", "invented-secrets.env");
const now = new Date(2026, 11, 14, 9, 0);
const DAY = "2026-12-14";

const me: RawAttendee = { email: "me@owner.example", name: null, self: true, response: "accepted" };
const guest = (email: string, name: string | null = null, response: RawAttendee["response"] = "accepted"): RawAttendee => ({ email, name, self: false, response });
const event = (id: string, attendees: RawAttendee[], extra: Partial<RawEvent> = {}): RawEvent => ({
  id, uid: id, title: `Meeting ${id}`, startsAt: "2026-12-14T11:00:00-05:00", endsAt: "2026-12-14T11:30:00-05:00", allDay: false, attendees, ...extra,
});
const thread = (id: string, days: number, subject = `Subject ${id}`): RawThread => ({ threadId: id, subject, date: new Date(Date.UTC(2026, 11, 14) - days * 86_400_000).toISOString(), openingLine: `Opening ${id}`, url: `https://mail.example/${id}` });

// Invented Notion: Acme Health is a Prospect with one subject page; Larkspur Labs is a Contract with none.
const page = (id: string, title: string, parent: string | null, edited = "2026-12-10T12:00:00.000Z") => ({
  object: "page", id, url: `https://www.notion.so/${id}`, last_edited_time: edited, archived: false, in_trash: false,
  parent: parent ? { type: "page_id", page_id: parent } : { type: "workspace", workspace: true },
  properties: { title: { type: "title", title: [{ plain_text: title }] } },
});
const PAGES = [page("root", "Codesplosion", null), page("prospects", "Prospects", "root"), page("contracts", "Contracts", "root"), page("co-acme", "Acme Health", "prospects"), page("co-lark", "Larkspur Labs", "contracts"), page("sub-pilot", "Pilot notes", "co-acme")];
const PARA = (text: string) => ({ object: "block", id: "b1", type: "paragraph", has_children: false, paragraph: { rich_text: [{ plain_text: text }] } });
const NOTES = "The pilot starts in January pending legal review.";

type Setup = {
  events?: RawEvent[];
  threads?: (days: number, addresses: string[]) => RawThread[];
  threadText?: (id: string) => { text: string; truncated: boolean };
  notionDown?: boolean;
  siteDown?: boolean;
  blocks?: unknown;
};

function world(s: Setup = {}) {
  const windows: number[] = [];
  const hits: string[] = [];
  const calendar: CalendarClient = { listEvents: async () => s.events ?? [] };
  const threads: GmailThreadsClient = {
    searchThreads: async ({ addresses, newerThanDays }) => (windows.push(newerThanDays), (s.threads ?? (() => []))(newerThanDays, addresses)),
    readThreadText: async (id) => (s.threadText ?? ((tid) => ({ text: `Text of ${tid} says hello to everyone.`, truncated: false })))(id),
  };
  const fetcher = async (url: string, _init?: RequestInit) => {
    const u = new URL(url);
    hits.push(u.hostname);
    if (u.hostname === "api.notion.com") {
      if (s.notionDown) return new Response("", { status: 500 });
      if (u.pathname === "/v1/search") return Response.json({ object: "list", results: PAGES, has_more: false, next_cursor: null });
      if (u.pathname === "/v1/blocks/sub-pilot/children") return Response.json(s.blocks ?? { results: [PARA(NOTES)], has_more: false, next_cursor: null });
      return Response.json({ results: [], has_more: false, next_cursor: null });
    }
    if (u.hostname === "news.google.com") return new Response(`<rss version="2.0"><channel><item><title>Acme news - Metro Paper</title><link>https://news.example/a</link><pubDate>${new Date(Date.now() - 3_600_000).toUTCString()}</pubDate></item></channel></rss>`);
    if (s.siteDown) return new Response("", { status: 500 });
    return new Response('<html><head><meta name="description" content="Clinics for everyone."></head></html>');
  };
  const deps = (extra: Partial<DossierDeps> = {}): DossierDeps => ({ calendar, threads, fetcher, overrides: {}, cache: new Map(), ...extra });
  return { deps, windows, hits };
}

async function withSecrets<T>(fn: () => Promise<T>): Promise<T> {
  const saved = process.env.DIGEST_SECRETS_FILE;
  process.env.DIGEST_SECRETS_FILE = SECRETS;
  try {
    return await fn();
  } finally {
    if (saved === undefined) delete process.env.DIGEST_SECRETS_FILE;
    else process.env.DIGEST_SECRETS_FILE = saved;
  }
}

const BRIEF_OK = {
  statements: [
    { text: "The pilot starts in January.", quote: NOTES, sourceId: "page:sub-pilot" },
    { text: "Thread t1 greets everyone.", quote: "Text of t1 says hello to everyone.", sourceId: "email:t1" },
  ],
};

test("only timed meetings the user hasn't declined, with another attendee who isn't a room, get a dossier", () => {
  assert.deepEqual(otherAttendees(event("a", [me, guest("pat@acmehealth.example", "Pat")])), [{ name: "Pat", email: "pat@acmehealth.example" }]);
  assert.equal(otherAttendees(event("allday", [me, guest("pat@acmehealth.example")], { allDay: true })), null);
  assert.equal(otherAttendees(event("solo", [])), null);
  assert.equal(otherAttendees(event("only-me", [me])), null);
  assert.equal(otherAttendees(event("declined", [{ ...me, response: "declined" }, guest("pat@acmehealth.example")])), null);
  assert.equal(otherAttendees(event("room", [me, guest("room@resource.calendar.google.com")])), null);
  assert.deepEqual(otherAttendees(event("dupes", [me, guest("Pat@acmehealth.example"), guest("pat@acmehealth.example"), guest("not an address")]))?.map((a) => a.email), ["Pat@acmehealth.example"]);
  assert.equal(otherAttendees(event("they-declined", [me, guest("pat@acmehealth.example", null, "declined")]))?.length, 1); // only the user's own decline matters
});

test("the section lists each meeting's other attendees, thread, company with stage and link, website and news, and a pending brief", async () => {
  await withSecrets(async () => {
    const { db, cleanup } = await tempDb();
    try {
      const w = world({
        events: [event("e1", [me, guest("pat@acmehealth.example", "Pat Doe")]), event("solo", [me]), event("allday", [me, guest("x@acmehealth.example")], { allDay: true })],
        threads: (days) => (days === 30 ? [thread("t1", 2), thread("t2", 5)] : []),
      });
      const section = await getDossiersSection(db, now, w.deps());
      assert.equal(section.data.length, 1);
      const d = Dossier.parse(section.data[0]);
      assert.deepEqual(d.attendees, [{ name: "Pat Doe", email: "pat@acmehealth.example" }]);
      assert.deepEqual(d.threads.map((t) => t.threadId), ["t1", "t2"]);
      assert.equal(d.threadWindowDays, 30);
      assert.deepEqual(d.company, {
        name: "Acme Health", notionUrl: "https://www.notion.so/co-acme", stage: "PROSPECT",
        website: { url: "https://acmehealth.example", description: "Clinics for everyone." },
        news: [{ title: "Acme news", source: "Metro Paper", url: "https://news.example/a", publishedAt: d.company!.news[0].publishedAt }],
      });
      assert.deepEqual(d.brief, { state: "pending" });
      assert.deepEqual(section.status, { scope: "DOSSIERS", refreshedAt: now.toISOString(), failures: [] });
      assert.equal(await db.aiCall.count(), 0); // a page load never calls AI
    } finally {
      await cleanup();
    }
  });
});

test("threads are searched over 30, then 90, then 365 days, stopping at the first window that finds any, at most 5", async () => {
  await withSecrets(async () => {
    const { db, cleanup } = await tempDb();
    try {
      const events = [event("e1", [me, guest("pat@other.example")])];
      const at90 = world({ events, threads: (days) => (days === 90 ? Array.from({ length: 8 }, (_, i) => thread(`t${i}`, 40 + i)) : []) });
      const found = (await getDossiersSection(db, now, at90.deps())).data[0];
      assert.deepEqual(at90.windows, [30, 90]);
      assert.equal(found.threadWindowDays, 90);
      assert.equal(found.threads.length, DOSSIER.threads);

      const none = world({ events });
      const empty = (await getDossiersSection(db, now, none.deps())).data[0];
      assert.deepEqual(none.windows, [30, 90, 365]);
      assert.equal(empty.threadWindowDays, null);
      assert.deepEqual(empty.threads, []);
    } finally {
      await cleanup();
    }
  });
});

test("a personal address, an unknown domain and a company from the override file are handled", async () => {
  await withSecrets(async () => {
    const { db, cleanup } = await tempDb();
    try {
      const w = world({ events: [event("personal", [me, guest("pat@gmail.com")]), event("unknown", [me, guest("pat@nobody.example")]), event("override", [me, guest("kim@mail.larkspur-holdings.example")])] });
      const section = await getDossiersSection(db, now, w.deps({ overrides: { "larkspur-holdings.example": "Larkspur Labs" } }));
      const byId = Object.fromEntries(section.data.map((d) => [d.calendarEventId, d]));
      assert.equal(byId.personal.company, null);
      assert.equal(byId.unknown.company, null);
      assert.equal(byId.override.company?.name, "Larkspur Labs");
      assert.equal(byId.override.company?.stage, "CONTRACT");
      assert.equal(byId.override.company?.website?.url, "https://larkspur-holdings.example"); // the matched attendee's registrable domain
      assert.deepEqual(w.hits.filter((h) => h.endsWith(".example") && !h.startsWith("nobody") && h !== "larkspur-holdings.example"), []);
    } finally {
      await cleanup();
    }
  });
});

test("each failing source is named and the others still show", async () => {
  await withSecrets(async () => {
    const { db, cleanup } = await tempDb();
    try {
      const events = [event("e1", [me, guest("pat@acmehealth.example")])];
      const gmail = world({ events });
      const gmailDown = gmail.deps({ threads: { searchThreads: async () => { throw new GoogleSignInNeeded("mail"); }, readThreadText: async () => ({ text: "", truncated: false }) } });
      const a = await getDossiersSection(db, now, gmailDown);
      assert.deepEqual(a.status.failures.map((f) => f.source), ["Gmail"]);
      assert.match(a.status.failures[0].message, /npm run check:google -- --sign-in/);
      assert.equal(a.data[0].company?.name, "Acme Health");
      assert.equal(a.status.refreshedAt, null);

      const notion = world({ events, notionDown: true });
      const b = await getDossiersSection(db, now, notion.deps());
      assert.deepEqual(b.status.failures.map((f) => f.source), ["Notion"]);
      assert.equal(b.data[0].company, null);
      assert.equal(b.data.length, 1);

      const site = world({ events, siteDown: true });
      const c = await getDossiersSection(db, now, site.deps());
      assert.deepEqual(c.status.failures.map((f) => f.source), ["Company website"]);
      assert.equal(c.data[0].company?.website?.description, null);
      assert.equal(c.data[0].company?.news.length, 1);

      const calendarDown = world().deps({ calendar: { listEvents: async () => { throw new GoogleError("Google Calendar answered 503."); } } });
      const d = await getDossiersSection(db, now, calendarDown);
      assert.deepEqual(d.data, []);
      assert.deepEqual(d.status.failures, [{ source: "Google Calendar", message: "Google Calendar answered 503." }]);
    } finally {
      await cleanup();
    }
  });
});

test("Notion, website and news come from the same-day cache on a page load, and a refresh reads them fresh", async () => {
  await withSecrets(async () => {
    const { db, cleanup } = await tempDb();
    try {
      const w = world({ events: [event("e1", [me, guest("pat@acmehealth.example")])] });
      const deps = w.deps();
      await getDossiersSection(db, now, deps);
      const first = w.hits.length;
      await getDossiersSection(db, now, deps);
      assert.equal(w.hits.length, first, "the second page load made no outside request");
      await refreshDossiersWith(db, now, deps);
      assert.ok(w.hits.length > first, "a refresh reads again");
      const tomorrow = new Date(2026, 11, 15, 9, 0);
      const before = w.hits.length;
      await getDossiersSection(db, tomorrow, deps);
      assert.ok(w.hits.length > before, "the cache is for one day");
    } finally {
      await cleanup();
    }
  });
});

test("a refresh writes the brief from the notes and the email, stores it, and records when the facts were ready", async () => {
  await withSecrets(async () => {
    const { db, cleanup } = await tempDb();
    try {
      const ai = scriptedClient({ text: json(BRIEF_OK) });
      const w = world({ events: [event("e1", [me, guest("pat@acmehealth.example")])], threads: (days) => (days === 30 ? [thread("t1", 2)] : []) });
      const section = await refreshDossiersWith(db, now, w.deps({ ai }));
      const brief = section.data[0].brief;
      assert.deepEqual(brief, { state: "ready", statements: [{ text: "The pilot starts in January." }, { text: "Thread t1 greets everyone." }] });
      assert.equal(ai.requests.length, 1);
      assert.ok(ai.requests[0].user.indexOf('<source id="email:t1">') < ai.requests[0].user.indexOf('<source id="page:sub-pilot">'), "newest source first");
      const row = await db.dossier.findFirstOrThrow({ where: { calendarEventId: "e1", date: DAY } });
      assert.equal(row.factsReadyAt?.toISOString(), now.toISOString());
      assert.equal((await db.brief.count({ where: { calendarEventId: "e1", date: DAY } })), 1);
      // The next page load shows the stored brief without a call.
      const loaded = await getDossiersSection(db, now, w.deps({ ai }));
      assert.deepEqual(loaded.data[0].brief, brief);
      assert.equal(ai.requests.length, 1);
    } finally {
      await cleanup();
    }
  });
});

test("the same facts reuse the stored brief with no second call, and a new email changes the input and writes a new brief", async () => {
  await withSecrets(async () => {
    const { db, cleanup } = await tempDb();
    try {
      const ai = scriptedClient({ text: json(BRIEF_OK) });
      let threads = [thread("t1", 2)];
      const w = world({ events: [event("e1", [me, guest("pat@acmehealth.example")])], threads: (days) => (days === 30 ? threads : []) });
      await refreshDossiersWith(db, now, w.deps({ ai }));
      const again = await refreshDossiersWith(db, now, w.deps({ ai }));
      assert.equal(ai.requests.length, 1);
      assert.equal(again.data[0].brief.state, "ready");
      threads = [thread("t3", 1), thread("t1", 2)];
      const next = scriptedClient({ text: json({ statements: [BRIEF_OK.statements[0], { text: "Thread t3 greets everyone.", quote: "Text of t3 says hello to everyone.", sourceId: "email:t3" }] }) });
      await refreshDossiersWith(db, now, w.deps({ ai: next }));
      assert.equal(next.requests.length, 1);
      assert.equal(await db.brief.count(), 2);
    } finally {
      await cleanup();
    }
  });
});

test("a meeting with no notes and no email states it and makes no AI call", async () => {
  await withSecrets(async () => {
    const { db, cleanup } = await tempDb();
    try {
      const ai = scriptedClient({ text: json(BRIEF_OK) });
      const w = world({ events: [event("e1", [me, guest("pat@nobody.example")])] });
      const section = await refreshDossiersWith(db, now, w.deps({ ai }));
      assert.deepEqual(section.data[0].brief, { state: "empty", message: "No notes or email to brief from yet." });
      assert.equal(ai.requests.length, 0);
      assert.equal(await db.aiCall.count(), 0);
    } finally {
      await cleanup();
    }
  });
});

test("a brief that failed for good is not retried, and a budget refusal shows the budget state and can try again", async () => {
  await withSecrets(async () => {
    const { db, cleanup } = await tempDb();
    try {
      const events = [event("e1", [me, guest("pat@acmehealth.example")])];
      const threads = (days: number) => (days === 30 ? [thread("t1", 2)] : []);
      const bad = scriptedClient({ text: json({ statements: [{ text: "Invented claim about prices.", quote: "This sentence appears in no source at all.", sourceId: "email:t1" }, { text: "Another invented claim.", quote: "Neither does this other sentence here.", sourceId: "page:sub-pilot" }] }) });
      const w = world({ events, threads });
      const first = await refreshDossiersWith(db, now, w.deps({ ai: bad }));
      assert.deepEqual(first.data[0].brief, { state: "failed", message: "Couldn't write the brief." });
      assert.equal((await db.aiCall.findFirstOrThrow()).outcome, "QUOTE_FAIL");
      const second = await refreshDossiersWith(db, now, w.deps({ ai: bad }));
      assert.equal(second.data[0].brief.state, "failed");
      assert.equal(bad.requests.length, 1, "the same input is not sent twice");
      assert.equal(await db.brief.count(), 0);
    } finally {
      await cleanup();
    }
  });
  await withSecrets(async () => {
    const { db, cleanup } = await tempDb();
    try {
      await db.aiCall.create({ data: { task: "DOSSIER_BRIEF", tier: "FAST", model: "m", effort: "low", promptVersion: "p", inputHash: "spent", costMicroUsd: 1_500_000, outcome: "OK", createdAt: now } });
      const ai = scriptedClient({ text: json(BRIEF_OK) });
      const w = world({ events: [event("e1", [me, guest("pat@acmehealth.example")])], threads: (days) => (days === 30 ? [thread("t1", 2)] : []) });
      const section = await refreshDossiersWith(db, now, w.deps({ ai }));
      assert.deepEqual(section.data[0].brief, { state: "budget", message: "Weekly AI budget reached. Briefs return Monday." });
      assert.equal(ai.requests.length, 0);
      await db.aiCall.deleteMany({ where: { inputHash: "spent" } }); // the week's budget is available again
      const retried = await refreshDossiersWith(db, now, w.deps({ ai }));
      assert.equal(retried.data[0].brief.state, "ready", "a budget refusal is retried on a later refresh");
    } finally {
      await cleanup();
    }
  });
});

test("brief text has its escaped angle brackets turned back", async () => {
  await withSecrets(async () => {
    const { db, cleanup } = await tempDb();
    try {
      const text = "Please review the <draft> before Friday afternoon.";
      const ai = scriptedClient({ text: json({ statements: [
        { text: "They want the &lt;draft&gt; reviewed.", quote: "Please review the &lt;draft&gt; before Friday afternoon.", sourceId: "email:t1" },
        { text: "Review is due Friday afternoon.", quote: "before Friday afternoon.", sourceId: "email:t1" },
      ] }) });
      const w = world({ events: [event("e1", [me, guest("pat@nobody.example")])], threads: (days) => (days === 30 ? [thread("t1", 2)] : []), threadText: () => ({ text, truncated: false }) });
      const section = await refreshDossiersWith(db, now, w.deps({ ai }));
      assert.equal(section.data[0].brief.state === "ready" && section.data[0].brief.statements[0].text, "They want the <draft> reviewed.");
      assert.deepEqual(await getDossiersSection(db, now, w.deps()).then((s) => s.data[0].brief), section.data[0].brief);
    } finally {
      await cleanup();
    }
  });
});

test("a subject page cut by the Notion reader is listed, and still listed on the next page load", async () => {
  await withSecrets(async () => {
    const { db, cleanup } = await tempDb();
    try {
      const blocks = { results: [PARA(NOTES)], has_more: true, next_cursor: "c1" };
      const ai = scriptedClient({ text: json(BRIEF_OK) });
      const w = world({ events: [event("e1", [me, guest("pat@acmehealth.example")])], threads: (days) => (days === 30 ? [thread("t1", 2)] : []), blocks });
      // The stub returns the same cursor again, so the reader flags the page as cut.
      const section = await refreshDossiersWith(db, now, w.deps({ ai }));
      assert.deepEqual(section.data[0].truncatedPages, [{ title: "Pilot notes", url: "https://www.notion.so/sub-pilot" }]);
      const deps = w.deps({ ai });
      await refreshDossiersWith(db, now, deps);
      assert.deepEqual((await getDossiersSection(db, now, deps)).data[0].truncatedPages, [{ title: "Pilot notes", url: "https://www.notion.so/sub-pilot" }]);
    } finally {
      await cleanup();
    }
  });
});

// ── Review fixes (Dec 13) ──────────────────────────────────

const WEEKLY = (id: string) => event(id, [me, guest("pat@acmehealth.example")], { title: "Weekly sync" });
const at30 = (...ts: RawThread[]) => (days: number) => (days === 30 ? ts : []);
const briefFor = (...ids: string[]) => ({ statements: [BRIEF_OK.statements[0], ...ids.map((id) => ({ text: `Thread ${id} greets everyone.`, quote: `Text of ${id} says hello to everyone.`, sourceId: `email:${id}` }))] });

test("a recurring meeting (new event ID, same input) shows its brief on page load after a refresh, with no second call", async () => {
  await withSecrets(async () => {
    const { db, cleanup } = await tempDb();
    try {
      const ai = scriptedClient({ text: json(BRIEF_OK) });
      const threads = at30(thread("t1", 2));
      const monday = new Date(2026, 11, 14, 9, 0);
      const tuesday = new Date(2026, 11, 15, 9, 0);
      await refreshDossiersWith(db, monday, world({ events: [WEEKLY("r1")], threads }).deps({ ai }));
      const next = world({ events: [WEEKLY("r2")], threads });
      assert.deepEqual((await getDossiersSection(db, tuesday, next.deps())).data[0].brief, { state: "pending" });
      await refreshDossiersWith(db, tuesday, next.deps({ ai }));
      const loaded = (await getDossiersSection(db, tuesday, next.deps())).data[0].brief;
      assert.equal(loaded.state, "ready");
      assert.equal(ai.requests.length, 1);
    } finally {
      await cleanup();
    }
  });
});

test("when the input flips back to an earlier hash, the meeting shows that earlier brief", async () => {
  await withSecrets(async () => {
    const { db, cleanup } = await tempDb();
    try {
      const ai = scriptedClient({ text: json(BRIEF_OK) }, { text: json(briefFor("t3")) });
      const events = [WEEKLY("e1")];
      const a = world({ events, threads: at30(thread("t1", 2)) });
      const b = world({ events, threads: at30(thread("t3", 1), thread("t1", 2)) });
      const textOf = async (w: ReturnType<typeof world>) => JSON.stringify((await getDossiersSection(db, now, w.deps())).data[0].brief);
      await refreshDossiersWith(db, now, a.deps({ ai }));
      const first = await textOf(a);
      await refreshDossiersWith(db, now, b.deps({ ai }));
      assert.notEqual(await textOf(b), first);
      await refreshDossiersWith(db, now, a.deps({ ai }));
      assert.equal(ai.requests.length, 2, "going back made no call");
      assert.equal(await textOf(a), first);
    } finally {
      await cleanup();
    }
  });
});

test("empty and failed states survive a page load, and so does a budget refusal", async () => {
  await withSecrets(async () => {
    const { db, cleanup } = await tempDb();
    try {
      const bad = scriptedClient({ text: json({ statements: [{ text: "Invented claim here.", quote: "This sentence is in no source at all.", sourceId: "email:t1" }, { text: "Another invented claim.", quote: "Neither is this other sentence here.", sourceId: "email:t1" }] }) });
      const events = [event("e-empty", [me, guest("pat@nobody.example")]), event("e-failed", [me, guest("pat@acmehealth.example")], { startsAt: "2026-12-14T12:00:00-05:00" })];
      const w = world({ events, threads: (days, addresses) => (days === 30 && addresses.includes("pat@acmehealth.example") ? [thread("t1", 2)] : []) });
      await refreshDossiersWith(db, now, w.deps({ ai: bad }));
      const loaded = await getDossiersSection(db, now, w.deps());
      assert.deepEqual(loaded.data.map((d) => d.brief.state), ["empty", "failed"]);
    } finally {
      await cleanup();
    }
  });
  await withSecrets(async () => {
    const { db, cleanup } = await tempDb();
    try {
      await db.aiCall.create({ data: { task: "DOSSIER_BRIEF", tier: "FAST", model: "m", effort: "low", promptVersion: "p", inputHash: "spent", costMicroUsd: 1_500_000, outcome: "OK", createdAt: now } });
      const w = world({ events: [WEEKLY("e1")], threads: at30(thread("t1", 2)) });
      await refreshDossiersWith(db, now, w.deps({ ai: scriptedClient({ text: json(BRIEF_OK) }) }));
      assert.equal((await getDossiersSection(db, now, w.deps())).data[0].brief.state, "budget");
    } finally {
      await cleanup();
    }
  });
});

test("two meetings with the same input in one refresh make one AI call and share one brief", async () => {
  await withSecrets(async () => {
    const { db, cleanup } = await tempDb();
    try {
      const ai = scriptedClient({ text: json(BRIEF_OK) });
      const w = world({ events: [WEEKLY("e1"), WEEKLY("e2")], threads: at30(thread("t1", 2)) });
      const section = await refreshDossiersWith(db, now, w.deps({ ai }));
      assert.deepEqual(section.data.map((d) => d.brief.state), ["ready", "ready"]);
      assert.equal(ai.requests.length, 1);
      const rows = await db.dossier.findMany({ where: { date: DAY } });
      assert.equal(rows.length, 2);
      assert.ok(rows[0].briefId && rows[0].briefId === rows[1].briefId);
      assert.equal(await db.brief.count(), 1);
    } finally {
      await cleanup();
    }
  });
});

test("only the first DOSSIER.maxMeetings meetings in start order get a dossier, the rest are named, and facts are read a few at a time", async () => {
  await withSecrets(async () => {
    const { db, cleanup } = await tempDb();
    try {
      const count = DOSSIER.maxMeetings + 2;
      const events = Array.from({ length: count }, (_, i) => event(`m${String(i).padStart(2, "0")}`, [me, guest(`p${i}@other${i}.example`)], { startsAt: `2026-12-14T${String(8 + Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}:00-05:00` })).reverse();
      let active = 0;
      let peak = 0;
      const w = world({ events });
      const deps = w.deps({ threads: { searchThreads: async () => { active++; peak = Math.max(peak, active); await new Promise((r) => setTimeout(r, 5)); active--; return []; }, readThreadText: async () => ({ text: "", truncated: false }) } });
      const section = await getDossiersSection(db, now, deps);
      assert.equal(section.data.length, DOSSIER.maxMeetings);
      assert.equal(section.data[0].calendarEventId, "m00");
      assert.deepEqual(section.status.failures.map((f) => f.message), ["2 later meetings have no dossier today."]);
      assert.ok(peak <= DOSSIER.readConcurrency, `peak ${peak}`);
    } finally {
      await cleanup();
    }
  });
});

test("two meetings with one company read its website and news once, in a page load and in a refresh, and a failed read is not kept", async () => {
  await withSecrets(async () => {
    const { db, cleanup } = await tempDb();
    try {
      const events = [event("e1", [me, guest("pat@acmehealth.example")]), event("e2", [me, guest("kim@acmehealth.example")], { startsAt: "2026-12-14T13:00:00-05:00" })];
      const loadW = world({ events });
      await getDossiersSection(db, now, loadW.deps());
      assert.equal(loadW.hits.filter((h) => h === "news.google.com").length, 1);
      assert.equal(loadW.hits.filter((h) => h === "acmehealth.example").length, 1);
      const refreshW = world({ events });
      await refreshDossiersWith(db, now, refreshW.deps());
      assert.equal(refreshW.hits.filter((h) => h === "news.google.com").length, 1);
      assert.equal(refreshW.hits.filter((h) => h === "acmehealth.example").length, 1);

      const down = world({ events: [events[0]], siteDown: true });
      const deps = down.deps();
      await getDossiersSection(db, now, deps);
      await getDossiersSection(db, now, deps);
      assert.equal(down.hits.filter((h) => h === "acmehealth.example").length, 2, "a failed website read is tried again");
      assert.equal(down.hits.filter((h) => h === "news.google.com").length, 1, "a good news read is kept");
    } finally {
      await cleanup();
    }
  });
});

test("a thread cut by the reader is listed with the pages the brief read only the start of", async () => {
  await withSecrets(async () => {
    const { db, cleanup } = await tempDb();
    try {
      const long = thread("t1", 2, "Long chain");
      const w = world({ events: [WEEKLY("e1")], threads: at30(long), threadText: () => ({ text: "A very long email chain with plenty to say.", truncated: true }) });
      const section = await refreshDossiersWith(db, now, w.deps({ ai: scriptedClient({ text: json({ statements: [{ text: "A long chain exists.", quote: "A very long email chain with plenty to say.", sourceId: "email:t1" }, { text: "The pilot starts in January.", quote: NOTES, sourceId: "page:sub-pilot" }] }) }) }));
      assert.deepEqual(section.data[0].truncatedPages, [{ title: "Long chain", url: long.url }]);
      assert.deepEqual((await getDossiersSection(db, now, w.deps())).data[0].truncatedPages, [{ title: "Long chain", url: long.url }]);
    } finally {
      await cleanup();
    }
  });
});

test("sources with unreadable dates sort as the oldest with a fixed order, so the same input always hashes the same", async () => {
  await withSecrets(async () => {
    const sent: string[] = [];
    for (const order of [["ta", "tb", "tc"], ["tc", "ta", "tb"]]) {
      const { db, cleanup } = await tempDb();
      try {
        const ai = scriptedClient({ text: json({ statements: [BRIEF_OK.statements[0], { text: "Thread ta greets everyone.", quote: "Text of ta says hello to everyone.", sourceId: "email:ta" }] }) });
        const threads = order.map((id) => ({ ...thread(id, 2), date: "not a date" }));
        await refreshDossiersWith(db, now, world({ events: [WEEKLY("e1")], threads: at30(...threads) }).deps({ ai }));
        sent.push(ai.requests[0].user);
      } finally {
        await cleanup();
      }
    }
    assert.equal(sent[0], sent[1]);
    assert.ok(sent[0].indexOf('id="email:ta"') < sent[0].indexOf('id="email:tb"'));
    assert.ok(sent[0].indexOf('id="page:sub-pilot"') < sent[0].indexOf('id="email:ta"'), "a dated page is newer than an undated thread");
  });
});
