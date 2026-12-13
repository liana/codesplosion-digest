import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NEWS } from "../config/news-sources.ts";
import { tempDb } from "../../test/db.ts";
import { getNewsPage, refreshNews } from "./news.ts";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

const fixture = (name: string) => readFileSync(new URL(`../../test/fixtures/feeds/${name}`, import.meta.url), "utf8");
const xml = (name: string) => () => new Response(fixture(name), { status: 200 });
const NOW = new Date("2026-12-09T12:00:00Z");
const DAY = 864e5;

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

const aiFeeds = {
  "simonwillison.net": xml("atom.xml"),
  "zapier.com": xml("categories.xml"),
  "claude.com": xml("rss-mixed.xml"),
  "www.paulmduvall.com": () => new Response("down", { status: 503 }),
};

test("a refresh fetches each feed once, stores items by url, and a second refresh adds no duplicates", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const hits = stub(aiFeeds);
    const page = await refreshNews(db, "AI", NOW);
    assert.deepEqual(hits, { "simonwillison.net": 1, "zapier.com": 1, "claude.com": 1, "www.paulmduvall.com": 1 });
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
    assert.deepEqual(fresh.staleSources.map((s) => s.sourceId), ["paul-duvall"]); // 503: never published anything
    assert.equal(fresh.staleSources[0].lastPublishedAt, null);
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
