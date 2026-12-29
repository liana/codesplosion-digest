import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NEWS } from "../config/news-sources.ts";
import type { GmailNewsClient, RawMessage } from "../contracts/gmail-client.ts";
import { GoogleError } from "../lib/google/errors.ts";
import { GoogleSignInNeeded } from "../contracts/tasks-client.ts";
import { tempDb } from "../../test/db.ts";
import { getNewsPage, refreshNews as refresh } from "./news.ts";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

const fixture = (name: string) => readFileSync(new URL(`../../test/fixtures/feeds/${name}`, import.meta.url), "utf8");
const xml = (name: string) => () => new Response(fixture(name), { status: 200 });
const NOW = new Date("2026-12-09T12:00:00Z");
const DAY = 864e5;

// A Gmail stub keyed by label name. Feed tests get a mailbox with nothing in it.
const inbox = (byLabel: Record<string, RawMessage[] | Error> = {}, calls: { label: string; after: Date; max: number }[] = []): GmailNewsClient => ({
  async listLabel(q) {
    calls.push(q);
    const got = byLabel[q.label] ?? [];
    if (got instanceof Error) throw got;
    return got;
  },
});
const refreshNews = (db: Parameters<typeof refresh>[0], lane: Parameters<typeof refresh>[1], now: Date, news: GmailNewsClient = inbox()) => refresh(db, lane, now, news);
const msg = (n: number, over: Partial<RawMessage> = {}): RawMessage => ({
  id: `m${n}`, subject: `Issue ${n}`, senderName: "Invented Weekly", senderEmail: "hello@weekly.example", date: new Date(NOW.getTime() - n * 36e5).toISOString(),
  snippet: `Opening lines of issue ${n}.`, url: `https://mail.example/#all/m${n}`, ...over,
});

// Maps each source's hostname to a handler and counts requests per host.
function stub(handlers: Record<string, () => Response>) {
  const hits: Record<string, number> = {};
  globalThis.fetch = (async (input: URL | string) => {
    const host = new URL(String(input)).hostname;
    hits[host] = (hits[host] ?? 0) + 1;
    const handler = handlers[host];
    if (!handler) throw new Error(`unexpected host ${host}`);
    return handler();
  }) as typeof fetch;
  return hits;
}

const emptyFeed = () => new Response('<?xml version="1.0"?><rss version="2.0"><channel><title>T</title></channel></rss>', { status: 200 });
const aiFeeds = {
  "simonwillison.net": xml("atom.xml"),
  "zapier.com": xml("categories.xml"),
  "claude.com": xml("rss-mixed.xml"),
  "www.paulmduvall.com": () => new Response("down", { status: 503 }),
  "martinfowler.com": emptyFeed,
  "hamel.dev": emptyFeed,
};

test("a refresh fetches each feed once, stores items by url, and a second refresh adds no duplicates", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const hits = stub(aiFeeds);
    const page = await refreshNews(db, "AI", NOW);
    assert.deepEqual(hits, { "simonwillison.net": 1, "zapier.com": 1, "claude.com": 1, "www.paulmduvall.com": 1, "martinfowler.com": 1, "hamel.dev": 1 });
    const stored = await db.newsItem.count();
    assert.equal(stored, 2 + 1 + 6); // atom 2, Zapier's AI story 1, mixed feed 6 (the javascript: link is dropped)
    await refreshNews(db, "AI", NOW);
    assert.equal(await db.newsItem.count(), stored);
    assert.equal(page.items.length, stored);
    assert.ok((await db.newsItem.findMany()).every((i) => i.lane === "AI" && i.access === "FEED"));
  } finally { await cleanup(); }
});

test("Zapier keeps only items in its onlyCategories", async () => {
  const { db, cleanup } = await tempDb();
  try {
    stub(aiFeeds);
    await refreshNews(db, "AI", NOW);
    const zapier = await db.newsItem.findMany({ where: { sourceId: "zapier" } });
    assert.deepEqual(zapier.map((i) => i.title), ["Ten ways to use an assistant at work"]);
  } finally { await cleanup(); }
});

test("one failing source never blocks the others and is named in the section status", async () => {
  const { db, cleanup } = await tempDb();
  try {
    stub({ ...aiFeeds, "claude.com": () => new Response("<html>not a feed</html>", { status: 200 }) });
    const page = await refreshNews(db, "AI", NOW);
    assert.deepEqual(page.status.failures.map((f) => f.source), ["Claude Blog", "Paul Duvall"]);
    assert.match(page.status.failures[1].message, /Paul Duvall didn't load/);
    assert.equal(page.status.scope, "NEWS_AI");
    assert.equal(page.status.refreshedAt, NOW.toISOString());
    assert.ok(page.items.some((i) => i.sourceId === "simon-willison"));
    const status = await db.sourceStatus.findUnique({ where: { sourceId: "paul-duvall" } });
    assert.match(status?.lastError ?? "", /503/);
    assert.equal(status?.lastPublishedAt, null);
    const runs = await db.refreshRun.findMany();
    assert.equal(runs.length, 1);
    assert.ok(runs[0].finishedAt);
  } finally { await cleanup(); }
});

test("SourceStatus records the newest publish date and checked time, and a failure keeps the last good date", async () => {
  const { db, cleanup } = await tempDb();
  try {
    stub(aiFeeds);
    await refreshNews(db, "AI", NOW);
    const ok = await db.sourceStatus.findUnique({ where: { sourceId: "simon-willison" } });
    assert.equal(ok?.lastPublishedAt?.toISOString(), "2026-12-08T10:00:00.000Z");
    assert.equal(ok?.lastCheckedAt.toISOString(), NOW.toISOString());
    assert.equal(ok?.lastError, null);
    stub({ ...aiFeeds, "simonwillison.net": () => new Response("down", { status: 500 }) });
    await refreshNews(db, "AI", new Date(NOW.getTime() + DAY));
    const failed = await db.sourceStatus.findUnique({ where: { sourceId: "simon-willison" } });
    assert.equal(failed?.lastPublishedAt?.toISOString(), "2026-12-08T10:00:00.000Z");
    assert.match(failed?.lastError ?? "", /500/);
  } finally { await cleanup(); }
});

test("a refresh deletes stored feed items older than keepDays and skips old items in the feed", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const old = new Date(NOW.getTime() - (NEWS.keepDays + 1) * DAY);
    await db.newsItem.create({ data: { sourceId: "simon-willison", lane: "AI", access: "FEED", title: "Old", summary: "", url: "https://notes.example/old", publishedAt: old } });
    await db.newsItem.create({ data: { sourceId: "healthcare-inbox", lane: "HEALTHCARE", access: "FEED", title: "Other lane", summary: "", url: "https://other.example/old", publishedAt: old } });
    stub(aiFeeds);
    await refreshNews(db, "AI", NOW);
    assert.equal(await db.newsItem.count({ where: { url: "https://notes.example/old" } }), 0);
    assert.equal(await db.newsItem.count({ where: { url: "https://other.example/old" } }), 1); // another lane is that lane's refresh to prune
    const later = new Date(NOW.getTime() + NEWS.keepDays * DAY); // the Dec 8 atom item is now past keepDays
    await refreshNews(db, "AI", later);
    assert.equal(await db.newsItem.count({ where: { sourceId: "simon-willison" } }), 0);
  } finally { await cleanup(); }
});

test("a page lists its lane newest first, capped at itemsPerPage, and never another lane's items", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const rows = Array.from({ length: NEWS.itemsPerPage + 10 }, (_, i) => ({
      sourceId: "claude-blog", lane: "AI" as const, access: "FEED" as const, title: `Item ${i}`, summary: "", url: `https://claude.example/${i}`, publishedAt: new Date(NOW.getTime() - i * 36e5),
    }));
    await db.newsItem.createMany({ data: [...rows, { sourceId: "design-milk", lane: "HOME_DESIGN", access: "FEED", title: "Elsewhere", summary: "", url: "https://milk.example/x", publishedAt: NOW }] });
    const page = await getNewsPage(db, "AI", NOW);
    assert.equal(page.items.length, NEWS.itemsPerPage);
    assert.equal(page.items[0].title, "Item 0");
    assert.equal(page.items[0].sourceName, "Claude Blog");
    assert.ok(page.items.every((i, n) => n === 0 || page.items[n - 1].publishedAt >= i.publishedAt));
    assert.equal(page.status.refreshedAt, null);
  } finally { await cleanup(); }
});

test("a source with no item in staleDays, or never, is flagged on its page", async () => {
  const { db, cleanup } = await tempDb();
  try {
    stub(aiFeeds);
    await refreshNews(db, "AI", NOW);
    const fresh = await getNewsPage(db, "AI", NOW);
    assert.deepEqual(fresh.staleSources.map((s) => s.sourceId), ["ai-inbox", "paul-duvall", "martin-fowler", "hamel-husain"]); // an empty mailbox, a 503 and two empty feeds: never published anything
    assert.equal(fresh.staleSources[1].lastPublishedAt, null);
    const month = await getNewsPage(db, "AI", new Date(NOW.getTime() + (NEWS.staleDays + 2) * DAY));
    const quiet = month.staleSources.find((s) => s.sourceId === "simon-willison");
    assert.equal(quiet?.lastPublishedAt, "2026-12-08T10:00:00.000Z");
    const boundary = await getNewsPage(db, "AI", new Date(Date.parse("2026-12-08T10:00:00Z") + NEWS.staleDays * DAY));
    assert.equal(boundary.staleSources.some((s) => s.sourceId === "simon-willison"), false); // exactly staleDays is not yet stale
  } finally { await cleanup(); }
});

test("a podcast feed's episodes store their title and summary and link to the episode; future dates are clamped", async () => {
  const { db, cleanup } = await tempDb();
  try {
    stub({
      "idbrief.substack.com": xml("atom.xml"),
      "feeds.simplecast.com": xml("podcast.xml"),
      "www.studiodesigner.com": xml("categories.xml"),
      "feeds.feedburner.com": xml("categories.xml"),
      "design-milk.com": xml("categories.xml"),
      "www.archdaily.com": xml("categories.xml"),
      "aec-business.com": xml("categories.xml"),
    });
    const early = new Date("2026-12-09T12:00:00Z"); // the episode is dated Dec 10
    const page = await refreshNews(db, "HOME_DESIGN", early);
    const ep = page.items.find((i) => i.sourceId === "business-of-home-podcast")!;
    assert.equal(ep.url, "https://show.example/episodes/showrooms-are-changing");
    assert.match(ep.summary, /^Host Dana Example/);
    assert.equal(ep.publishedAt, early.toISOString());
    assert.deepEqual(page.status.failures, []);
  } finally { await cleanup(); }
});

const feed = (items: { title: string; url?: string; date?: string }[]) =>
  `<?xml version="1.0"?><rss version="2.0"><channel><title>T</title>${items
    .map((i, n) => `<item><title>${i.title}</title><link>${i.url ?? `https://news.example/${n}-${encodeURIComponent(i.title)}`}</link>${i.date ? `<pubDate>${i.date}</pubDate>` : ""}</item>`)
    .join("")}</channel></rss>`;
const ok = (body: string) => () => new Response(body, { status: 200 });
const down = () => new Response("down", { status: 503 });
const quietAi = { "simonwillison.net": down, "zapier.com": down, "claude.com": down, "www.paulmduvall.com": down, "martinfowler.com": down, "hamel.dev": down };

test("a feed larger than NEWS.maxFeedBytes fails that source by name while the others continue", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const chunk = new Uint8Array(1_000_000).fill(32);
    let sent = 0;
    const endless = () => new Response(new ReadableStream({ pull(c) { sent++; if (sent > 50) return c.close(); c.enqueue(chunk); } }), { status: 200 });
    stub({ ...aiFeeds, "claude.com": endless });
    const page = await refreshNews(db, "AI", NOW);
    assert.ok(page.status.failures.some((f) => f.source === "Claude Blog"));
    assert.ok(sent <= NEWS.maxFeedBytes / chunk.length + 2, `read ${sent} chunks`); // stopped reading soon after the cap
    assert.match((await db.sourceStatus.findUnique({ where: { sourceId: "claude-blog" } }))?.lastError ?? "", /larger than/);
    assert.ok(page.items.some((i) => i.sourceId === "simon-willison"));
  } finally { await cleanup(); }
});

test("a feed with more than NEWS.maxPerSource items stores only the newest", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const many = Array.from({ length: NEWS.maxPerSource + 20 }, (_, n) => ({ title: `Post ${n}`, date: new Date(NOW.getTime() - n * 3_600_000).toUTCString() }));
    stub({ ...quietAi, "claude.com": ok(feed(many)) });
    await refreshNews(db, "AI", NOW);
    const rows = await db.newsItem.findMany({ where: { sourceId: "claude-blog" } });
    assert.equal(rows.length, NEWS.maxPerSource);
    assert.ok(rows.some((r) => r.title === "Post 0") && !rows.some((r) => r.title === `Post ${NEWS.maxPerSource}`));
  } finally { await cleanup(); }
});

for (const [first, second] of [["simonwillison.net", "claude.com"], ["claude.com", "simonwillison.net"]] as const) {
  test(`two sources sharing a url: ${first} refreshed first keeps the item and the other cannot overwrite it`, async () => {
    const { db, cleanup } = await tempDb();
    try {
      const shared = "https://shared.example/post";
      const date = "Mon, 07 Dec 2026 10:00:00 GMT";
      const owners: Record<string, string> = { "simonwillison.net": "simon-willison", "claude.com": "claude-blog" };
      const body = (host: string) => feed([{ title: `Title from ${host}`, url: shared, date }]);
      stub({ ...quietAi, [first]: ok(body(first)) });
      await refreshNews(db, "AI", NOW);
      stub({ ...quietAi, [first]: ok(body(first)), [second]: ok(body(second).replace(date, "Tue, 08 Dec 2026 10:00:00 GMT")) });
      await refreshNews(db, "AI", NOW);
      const rows = await db.newsItem.findMany({ where: { url: shared } });
      assert.equal(rows.length, 1);
      assert.equal(rows[0].sourceId, owners[first]);
      assert.equal(rows[0].title, `Title from ${first}`);
      assert.equal(rows[0].publishedAt.toISOString(), "2026-12-07T10:00:00.000Z");
      const loser = await db.sourceStatus.findUnique({ where: { sourceId: owners[second] } });
      assert.equal(loser?.lastPublishedAt, null); // the shared item does not count for the source that does not own it
    } finally { await cleanup(); }
  });
}

test("an owner's refresh updates only title, summary and publishedAt", async () => {
  const { db, cleanup } = await tempDb();
  try {
    stub({ ...quietAi, "claude.com": ok(feed([{ title: "First", url: "https://c.example/a", date: "Mon, 07 Dec 2026 10:00:00 GMT" }])) });
    await refreshNews(db, "AI", NOW);
    stub({ ...quietAi, "claude.com": ok(feed([{ title: "Second", url: "https://c.example/a", date: "Tue, 08 Dec 2026 10:00:00 GMT" }])) });
    await refreshNews(db, "AI", NOW);
    const [row] = await db.newsItem.findMany({ where: { url: "https://c.example/a" } });
    assert.deepEqual([row.title, row.sourceId, row.lane, row.access], ["Second", "claude-blog", "AI", "FEED"]);
  } finally { await cleanup(); }
});

test("a feed whose every date is unreadable names the source in the failures; a feed with some readable dates does not", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const bad = feed([{ title: "A", date: "Mon, 07 Dec 2026 10:00:00 XYZ" }, { title: "B", date: "sometime last week" }]);
    const mixed = feed([{ title: "C", date: "Mon, 07 Dec 2026 10:00:00 XYZ" }, { title: "D", date: "Mon, 07 Dec 2026 10:00:00 GMT" }]);
    stub({ ...quietAi, "claude.com": ok(bad), "simonwillison.net": ok(mixed) });
    const page = await refreshNews(db, "AI", NOW);
    const names = page.status.failures.map((f) => f.source);
    assert.ok(names.includes("Claude Blog") && !names.includes("Simon Willison"));
    assert.match(page.status.failures.find((f) => f.source === "Claude Blog")!.message, /dates that can't be read/);
    assert.match((await db.sourceStatus.findUnique({ where: { sourceId: "claude-blog" } }))?.lastError ?? "", /no date could be read/);
    assert.deepEqual(page.items.map((i) => i.title), ["D"]);
  } finally { await cleanup(); }
});

test("a feed dated with CET and BST zones stores its items", async () => {
  const { db, cleanup } = await tempDb();
  try {
    stub({ ...quietAi, "claude.com": ok(feed([{ title: "Berlin", date: "Mon, 07 Dec 2026 10:00:00 CET" }, { title: "London", date: "Mon, 07 Dec 2026 10:00:00 BST" }])) });
    const page = await refreshNews(db, "AI", NOW);
    assert.deepEqual(page.status.failures.map((f) => f.source).filter((s) => s === "Claude Blog"), []);
    assert.equal(page.items.length, 2);
  } finally { await cleanup(); }
});

test("items dated more than a day ahead are skipped and do not advance lastPublishedAt; within a day they clamp to now", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const far = new Date(NOW.getTime() + 3 * DAY).toUTCString();
    stub({ ...quietAi, "claude.com": ok(feed([{ title: "Far future", date: far }])) });
    const page = await refreshNews(db, "AI", NOW);
    assert.equal(await db.newsItem.count({ where: { sourceId: "claude-blog" } }), 0);
    assert.equal((await db.sourceStatus.findUnique({ where: { sourceId: "claude-blog" } }))?.lastPublishedAt, null);
    assert.ok(page.staleSources.some((s) => s.sourceId === "claude-blog"));
    const near = new Date(NOW.getTime() + 3_600_000).toUTCString();
    stub({ ...quietAi, "claude.com": ok(feed([{ title: "Near future", date: near }])) });
    await refreshNews(db, "AI", NOW);
    assert.equal((await db.sourceStatus.findUnique({ where: { sourceId: "claude-blog" } }))?.lastPublishedAt?.toISOString(), NOW.toISOString());
  } finally { await cleanup(); }
});

const AI_LABEL = "Newsletters/AI News";
const HC_LABEL = "Newsletters/Healthcare News";
const OOP_LABEL = "Newsletters/Healthcare News/OOP";

test("inbox sources store INBOX items with the sender, snippet and Gmail link, and read each label for keepDays up to maxPerSource", async () => {
  const { db, cleanup } = await tempDb();
  try {
    stub(aiFeeds);
    const calls: { label: string; after: Date; max: number }[] = [];
    const page = await refreshNews(db, "AI", NOW, inbox({ [AI_LABEL]: [msg(1), msg(2, { senderName: null, senderEmail: "bare@weekly.example", subject: "" })] }, calls));
    assert.deepEqual(calls.map((c) => [c.label, c.max, c.after.toISOString()]), [[AI_LABEL, NEWS.maxPerSource, new Date(NOW.getTime() - NEWS.keepDays * DAY).toISOString()]]);
    const rows = await db.newsItem.findMany({ where: { access: "INBOX" }, orderBy: { url: "asc" } });
    assert.deepEqual(rows.map((r) => [r.sourceId, r.lane, r.title, r.summary, r.sender, r.url]), [
      ["ai-inbox", "AI", "Issue 1", "Opening lines of issue 1.", "Invented Weekly", "https://mail.example/#all/m1"],
      ["ai-inbox", "AI", "(no subject)", "Opening lines of issue 2.", "bare@weekly.example", "https://mail.example/#all/m2"],
    ]);
    const shown = page.items.find((i) => i.title === "Issue 1")!;
    assert.deepEqual([shown.access, shown.sender, shown.sourceName], ["INBOX", "Invented Weekly", "AI newsletters"]);
    assert.equal(page.items.some((i) => i.access === "FEED"), true); // beside the feed items
    const status = await db.sourceStatus.findUnique({ where: { sourceId: "ai-inbox" } });
    assert.equal(status?.lastPublishedAt?.toISOString(), msg(1).date);
    assert.equal(page.staleSources.some((s) => s.sourceId === "ai-inbox"), false);
    await refreshNews(db, "AI", NOW, inbox({ [AI_LABEL]: [msg(1), msg(2)] }));
    assert.equal(await db.newsItem.count({ where: { access: "INBOX" } }), 2); // a second refresh adds no duplicates
  } finally { await cleanup(); }
});

test("a message from a skipFrom sender is dropped, matched case-insensitively on the display name, and OOP is read as its own label", async () => {
  const { db, cleanup } = await tempDb();
  try {
    stub({ "www.statnews.com": down, "techcrunch.com": down, "rss.beehiiv.com": down });
    const calls: { label: string; max: number }[] = [];
    await refreshNews(db, "HEALTHCARE", NOW, inbox({
      [HC_LABEL]: [msg(1, { senderName: "health tech NERDS", url: "https://mail.example/#all/skip" }), msg(2, { senderName: "Clinic Notes" })],
      [OOP_LABEL]: [msg(3, { senderName: "Health Tech Nerds" })], // OOP has no skipFrom
    }, calls as never));
    // A source with skipFrom asks for twice as many, so skipped mail doesn't crowd out the rest.
    assert.deepEqual(calls.map((c) => [c.label, c.max]).sort(), [[HC_LABEL, NEWS.maxPerSource * 2], [OOP_LABEL, NEWS.maxPerSource]]);
    const rows = await db.newsItem.findMany({ orderBy: { url: "asc" } });
    assert.deepEqual(rows.map((r) => [r.sourceId, r.sender]), [["healthcare-inbox", "Clinic Notes"], ["healthcare-oop-inbox", "Health Tech Nerds"]]);
  } finally { await cleanup(); }
});

test("an inbox item never takes over a url another source owns", async () => {
  const { db, cleanup } = await tempDb();
  try {
    stub(aiFeeds);
    await db.newsItem.create({ data: { sourceId: "claude-blog", lane: "AI", access: "FEED", title: "Owned", summary: "", url: "https://mail.example/#all/m1", publishedAt: NOW } });
    await refreshNews(db, "AI", NOW, inbox({ [AI_LABEL]: [msg(1)] }));
    const row = await db.newsItem.findUnique({ where: { url: "https://mail.example/#all/m1" } });
    assert.deepEqual([row?.sourceId, row?.title, row?.access], ["claude-blog", "Owned", "FEED"]);
    assert.equal((await db.sourceStatus.findUnique({ where: { sourceId: "ai-inbox" } }))?.lastPublishedAt, null);
  } finally { await cleanup(); }
});

test("a failing inbox source is named in the status, records its error, and never blocks the feeds", async () => {
  const { db, cleanup } = await tempDb();
  try {
    stub(aiFeeds);
    const page = await refreshNews(db, "AI", NOW, inbox({ [AI_LABEL]: new GoogleError("Gmail answered 500.") }));
    assert.deepEqual(page.status.failures.map((f) => [f.source, f.message]), [["AI newsletters", "Gmail answered 500."], ["Paul Duvall", "Paul Duvall didn't load. Refresh to try again."]]);
    assert.ok(page.items.some((i) => i.sourceId === "simon-willison"));
    assert.match((await db.sourceStatus.findUnique({ where: { sourceId: "ai-inbox" } }))?.lastError ?? "", /500/);
    const other = await refreshNews(db, "AI", new Date(NOW.getTime() + 1000), inbox({ [AI_LABEL]: new Error("secret detail") }));
    assert.equal(other.status.failures[0].message, "AI newsletters didn't load. Refresh to try again.");
  } finally { await cleanup(); }
});

test("a missing or revoked mail token shows the sign-in command", async () => {
  const { db, cleanup } = await tempDb();
  try {
    stub(aiFeeds);
    const page = await refreshNews(db, "AI", NOW, inbox({ [AI_LABEL]: new GoogleSignInNeeded("mail") }));
    assert.match(page.status.failures[0].message, /^Google sign-in needed: run /);
    assert.equal(page.status.failures[0].source, "AI newsletters");
  } finally { await cleanup(); }
});

test("an inbox source with nothing in staleDays is flagged, and old inbox items are pruned with the feeds", async () => {
  const { db, cleanup } = await tempDb();
  try {
    stub(aiFeeds);
    await db.newsItem.create({ data: { sourceId: "ai-inbox", lane: "AI", access: "INBOX", title: "Old", summary: "", url: "https://mail.example/#all/old", sender: "X", publishedAt: new Date(NOW.getTime() - (NEWS.keepDays + 1) * DAY) } });
    await refreshNews(db, "AI", NOW, inbox({ [AI_LABEL]: [msg(1)] }));
    assert.equal(await db.newsItem.count({ where: { url: "https://mail.example/#all/old" } }), 0);
    const month = await getNewsPage(db, "AI", new Date(NOW.getTime() + (NEWS.staleDays + 2) * DAY));
    assert.ok(month.staleSources.some((s) => s.sourceId === "ai-inbox"));
  } finally { await cleanup(); }
});

test("a quiet source keeps its newest minPerSource items on the page when a busy source fills itemsPerPage", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const busy = Array.from({ length: NEWS.itemsPerPage + 5 }, (_, i) => ({
      sourceId: "claude-blog", lane: "AI" as const, access: "FEED" as const, title: `Busy ${i}`, summary: "", url: `https://claude.example/${i}`, publishedAt: new Date(NOW.getTime() - i * 36e5),
    }));
    const quiet = Array.from({ length: NEWS.minPerSource + 2 }, (_, i) => ({
      sourceId: "simon-willison", lane: "AI" as const, access: "FEED" as const, title: `Quiet ${i}`, summary: "", url: `https://simon.example/${i}`, publishedAt: new Date(NOW.getTime() - (30 + i) * DAY),
    }));
    await db.newsItem.createMany({ data: [...busy, ...quiet] });
    const page = await getNewsPage(db, "AI", NOW);
    assert.deepEqual(page.items.filter((i) => i.sourceId === "simon-willison").map((i) => i.title), ["Quiet 0", "Quiet 1", "Quiet 2"]);
    assert.equal(page.items.length, NEWS.itemsPerPage + NEWS.minPerSource);
    assert.ok(page.items.every((i, n) => n === 0 || page.items[n - 1].publishedAt >= i.publishedAt));
  } finally { await cleanup(); }
});

test("refreshes of one lane that overlap share one run", async () => {
  const { db, cleanup } = await tempDb();
  try {
    stub(aiFeeds);
    const [a, b] = await Promise.all([refreshNews(db, "AI", NOW), refreshNews(db, "AI", NOW)]);
    assert.equal(a, b);
    assert.equal(await db.refreshRun.count({ where: { scope: "NEWS_AI" } }), 1);
  } finally { await cleanup(); }
});
