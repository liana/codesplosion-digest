// The three newsletter pages. FEED sources in src/config/news-sources.ts are fetched over HTTP (4a); INBOX sources are
// read from the personal Gmail account's newsletter labels (4b). Items are stored as NewsItem rows so a page opens without refetching.
import { NEWS } from "../config/news-sources.ts";
import type { GmailNewsClient } from "../contracts/gmail-client.ts";
import { dayKey } from "../lib/dates.ts";
import type { Db } from "../lib/db.ts";
import { politeFetch } from "../lib/fetch.ts";
import { readCapped } from "../lib/read-capped.ts";
import { googleMessage } from "../lib/google/errors.ts";
import { getGmailNewsClient } from "../lib/google/index.ts";
import type { NewsLane, NewsPageView, SourceFailure } from "../lib/view-types.ts";
import { parseNewsFeed, type ParsedItem } from "./feeds/parse.ts";
import { feedSources, inboxSources, laneSources, type FeedSource, type InboxSource } from "./feeds/sources.ts";

const DAY_MS = 864e5;

const scopeOf = (lane: NewsLane) => `NEWS_${lane}` as const;

// An item dated more than a day ahead is a broken date, so it is skipped; clamping it would pass for a fresh publish.
const FUTURE_SLACK_MS = DAY_MS;

// Thrown when a feed has items and none of their dates can be read; the section names the source.
export class UnreadableDates extends Error {}

async function readFeed(source: FeedSource, now: Date): Promise<ParsedItem[]> {
  const res = await politeFetch(source.url);
  if (!res.ok) throw new Error(`The feed answered ${res.status}.`);
  // Zapier-style sources keep only the stories in their categories; the cap keeps the newest items.
  const items = parseNewsFeed(await readCapped(res, NEWS.maxFeedBytes), { onlyCategories: source.onlyCategories, onlyTitleWords: source.onlyTitleWords, max: NEWS.maxPerSource });
  if (items.length > 0 && items.every((i) => i.publishedAt === null)) throw new UnreadableDates(`${source.name} has items but no date could be read.`);
  const limit = now.getTime() + FUTURE_SLACK_MS;
  // A publisher's clock can run a little ahead; an item within a day never dates from the future.
  return items
    .filter((i) => !i.publishedAt || i.publishedAt.getTime() <= limit)
    .map((i) => (i.publishedAt && i.publishedAt > now ? { ...i, publishedAt: now } : i));
}

// What is stored for one item. Inbox items carry the sender's name (or address).
type StoredItem = Pick<ParsedItem, "title" | "summary" | "url" | "publishedAt"> & { sender?: string };

// The inbox messages of one source, as stored items. A message from a skipFrom sender is dropped (that newsletter is read from its feed).
async function readInbox(source: InboxSource, news: GmailNewsClient, now: Date): Promise<StoredItem[]> {
  const after = new Date(now.getTime() - NEWS.keepDays * DAY_MS);
  // Skipped senders would use up slots, so a source with skipFrom asks for twice as many; storeSource keeps maxPerSource.
  const max = source.skipFrom?.length ? NEWS.maxPerSource * 2 : NEWS.maxPerSource;
  const messages = await news.listLabel({ label: source.label, after, max });
  const skip = (source.skipFrom ?? []).map((s) => s.toLowerCase());
  return messages
    .filter((m) => !skip.some((s) => (m.senderName ?? "").toLowerCase().includes(s)))
    .map((m) => ({ title: m.subject || "(no subject)", summary: m.snippet, url: m.url, publishedAt: new Date(m.date), sender: m.senderName ?? m.senderEmail }));
}

async function storeSource(db: Db, lane: NewsLane, source: { id: string }, items: StoredItem[], now: Date, access: "FEED" | "INBOX" = "FEED"): Promise<void> {
  const dated = items.filter((i): i is StoredItem & { publishedAt: Date } => i.publishedAt !== null).sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime());
  const cutoff = new Date(now.getTime() - NEWS.keepDays * DAY_MS);
  const elsewhere = new Set<string>(); // urls that already belong to another source; never taken over, never counted here
  for (const i of dated.filter((d) => d.publishedAt >= cutoff).slice(0, NEWS.maxPerSource)) {
    const fresh = { title: i.title, summary: i.summary, publishedAt: i.publishedAt, ...(access === "INBOX" ? { sender: i.sender ?? null } : {}) };
    const existing = await db.newsItem.findUnique({ where: { url: i.url } });
    if (existing && existing.sourceId !== source.id) { elsewhere.add(i.url); continue; }
    if (existing) { await db.newsItem.update({ where: { url: i.url }, data: fresh }); continue; }
    try {
      await db.newsItem.create({ data: { ...fresh, url: i.url, sourceId: source.id, lane, access } });
    } catch (err) {
      // A source refreshing at the same moment may have created the row first.
      const row = await db.newsItem.findUnique({ where: { url: i.url } });
      if (!row) throw err;
      if (row.sourceId !== source.id) elsewhere.add(i.url);
    }
  }
  const prior = await db.sourceStatus.findUnique({ where: { sourceId: source.id } });
  const newest = [prior?.lastPublishedAt, dated.find((d) => !elsewhere.has(d.url))?.publishedAt].filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
  const row = { lastPublishedAt: newest, lastCheckedAt: now, lastError: null };
  await db.sourceStatus.upsert({ where: { sourceId: source.id }, create: { sourceId: source.id, ...row }, update: row });
}

async function recordFailure(db: Db, source: { id: string }, err: unknown, now: Date): Promise<void> {
  const lastError = err instanceof Error ? err.message : String(err);
  await db.sourceStatus.upsert({
    where: { sourceId: source.id },
    create: { sourceId: source.id, lastPublishedAt: null, lastCheckedAt: now, lastError },
    update: { lastCheckedAt: now, lastError }, // the last good publish date stays
  });
}

// The stored items for one lane, newest first, with stale sources flagged.
export async function getNewsPage(db: Db, lane: NewsLane, now: Date): Promise<NewsPageView> {
  const sources = laneSources(lane);
  const names = new Map(sources.map((s) => [s.id, s]));
  const order = [{ publishedAt: "desc" as const }, { id: "asc" as const }];
  // The newest items across the lane, plus each source's newest few, so a quiet source is never crowded off by a busy one.
  const [newest, perSource, statuses, run] = await Promise.all([
    db.newsItem.findMany({ where: { lane, sourceId: { in: sources.map((s) => s.id) } }, orderBy: order, take: NEWS.itemsPerPage }),
    Promise.all(sources.map((s) => db.newsItem.findMany({ where: { lane, sourceId: s.id }, orderBy: order, take: NEWS.minPerSource }))),
    db.sourceStatus.findMany({ where: { sourceId: { in: sources.map((s) => s.id) } } }),
    db.refreshRun.findFirst({ where: { scope: scopeOf(lane), finishedAt: { not: null } }, orderBy: { finishedAt: "desc" } }),
  ]);
  const byId = new Map([...newest, ...perSource.flat()].map((r) => [r.id, r]));
  const rows = [...byId.values()].sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const last = new Map(statuses.map((s) => [s.sourceId, s.lastPublishedAt]));
  return {
    lane,
    items: rows.map((r) => ({
      id: r.id,
      sourceId: r.sourceId,
      sourceName: names.get(r.sourceId)?.name ?? r.sourceId,
      access: r.access,
      title: r.title,
      summary: r.summary,
      sender: r.sender,
      url: r.url,
      publishedAt: r.publishedAt.toISOString(),
    })),
    staleSources: sources.flatMap((s) => {
      const lastPublishedAt = last.get(s.id) ?? null;
      const stale = !lastPublishedAt || now.getTime() - lastPublishedAt.getTime() > NEWS.staleDays * DAY_MS;
      return stale ? [{ sourceId: s.id, name: s.name, lastPublishedAt: lastPublishedAt?.toISOString() ?? null }] : [];
    }),
    status: { scope: scopeOf(lane), refreshedAt: run?.finishedAt?.toISOString() ?? null, failures: (run?.failures as SourceFailure[] | undefined) ?? [] },
  };
}

// Refreshes in flight, per database and lane, so a page-open refresh and a Refresh click that overlap share one run.
const inflight = new WeakMap<Db, Map<NewsLane, Promise<NewsPageView>>>();

// Fetches each source in the lane once, stores new items and updates SourceStatus. Writes a RefreshRun.
// One source failing never blocks the others; each failure is named in the section status.
// `news` is the Gmail read for the lane's inbox sources; tests pass a stub.
export function refreshNews(db: Db, lane: NewsLane, now: Date, news?: GmailNewsClient): Promise<NewsPageView> {
  const byLane = inflight.get(db) ?? new Map<NewsLane, Promise<NewsPageView>>();
  inflight.set(db, byLane);
  const running = byLane.get(lane);
  if (running) return running;
  const started = refreshLane(db, lane, now, news).finally(() => {
    if (byLane.get(lane) === started) byLane.delete(lane);
  });
  byLane.set(lane, started);
  return started;
}

async function refreshLane(db: Db, lane: NewsLane, now: Date, news?: GmailNewsClient): Promise<NewsPageView> {
  const run = await db.refreshRun.create({ data: { scope: scopeOf(lane), date: dayKey(now), startedAt: now } });
  const failures: SourceFailure[] = [];
  try {
    const fail = async (source: { id: string; name: string }, message: string, err: unknown) => {
      failures.push({ source: source.name, message });
      await recordFailure(db, source, err, now).catch(() => undefined);
    };
    await Promise.all([
      ...inboxSources(lane).map(async (source) => {
        try {
          await storeSource(db, lane, source, await readInbox(source, news ?? getGmailNewsClient(), now), now, "INBOX");
        } catch (err) {
          await fail(source, googleMessage(err, `${source.name} didn't load. Refresh to try again.`), err);
        }
      }),
      ...feedSources(lane).map(async (source) => {
        try {
          await storeSource(db, lane, source, await readFeed(source, now), now);
        } catch (err) {
          await fail(source, err instanceof UnreadableDates ? `${source.name} has items with dates that can't be read.` : `${source.name} didn't load. Refresh to try again.`, err);
        }
      }),
    ]);
    const order = new Map(laneSources(lane).map((s, i) => [s.name, i]));
    failures.sort((a, b) => order.get(a.source)! - order.get(b.source)!);
    await db.newsItem.deleteMany({ where: { lane, publishedAt: { lt: new Date(now.getTime() - NEWS.keepDays * DAY_MS) } } });
  } finally {
    await db.refreshRun.update({ where: { id: run.id }, data: { finishedAt: now, failures } });
  }
  return getNewsPage(db, lane, now);
}
