// The FEED sources of a lane, from config. One copy, shared by the service and the pages.
import { NEWS_SOURCES, type NewsSource } from "../../config/news-sources.ts";
import type { NewsLane } from "../../lib/view-types.ts";

export type FeedSource = Extract<NewsSource, { access: "FEED" }>;
export type KeySource = { id: string; name: string };

export const feedSources = (lane: NewsLane): FeedSource[] => NEWS_SOURCES.filter((s): s is FeedSource => s.lane === lane && s.access === "FEED");
export const keySources = (lane: NewsLane): KeySource[] => feedSources(lane).map(({ id, name }) => ({ id, name }));
