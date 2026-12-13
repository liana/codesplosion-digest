// Slice 4a (wave 1 stub). The three newsletter pages. 4a reads the FEED sources in src/config/news-sources.ts;
// 4b adds the INBOX sources. Items are stored as NewsItem rows so a page opens without refetching.
import type { Db } from "../lib/db.ts";
import { NotBuilt } from "../lib/not-built.ts";
import type { NewsLane, NewsPageView } from "../lib/view-types.ts";

// The stored items for one lane, newest first, with stale sources flagged.
export async function getNewsPage(_db: Db, lane: NewsLane, _now: Date): Promise<NewsPageView> {
  throw new NotBuilt(`${lane} news page`);
}

// Fetches each source in the lane once, stores new items and updates SourceStatus. Writes a RefreshRun.
export async function refreshNews(_db: Db, lane: NewsLane, _now: Date): Promise<NewsPageView> {
  throw new NotBuilt(`NEWS_${lane} refresh`);
}
