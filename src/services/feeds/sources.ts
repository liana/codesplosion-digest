// The sources of a lane, from config. One copy, shared by the service and the pages.
import { NEWS_SOURCES, type NewsSource } from "../../config/news-sources.ts";
import type { NewsLane } from "../../lib/view-types.ts";

export type FeedSource = Extract<NewsSource, { access: "FEED" }>;
export type InboxSource = Extract<NewsSource, { access: "INBOX" }>;
export type KeySource = { id: string; name: string };

export const laneSources = (lane: NewsLane): NewsSource[] => NEWS_SOURCES.filter((s) => s.lane === lane);
export const feedSources = (lane: NewsLane): FeedSource[] => NEWS_SOURCES.filter((s): s is FeedSource => s.lane === lane && s.access === "FEED");
export const inboxSources = (lane: NewsLane): InboxSource[] => NEWS_SOURCES.filter((s): s is InboxSource => s.lane === lane && s.access === "INBOX");
// The page key lists every source in the lane, inbox and feed, in config order.
export const keySources = (lane: NewsLane): KeySource[] => laneSources(lane).map(({ id, name }) => ({ id, name }));
