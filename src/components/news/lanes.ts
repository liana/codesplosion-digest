// What differs per newsletter page: its address, its masthead words and the colors its sources wear.
import { NEWS_SOURCES } from "../../config/news-sources.ts";
import type { NewsLane } from "../../lib/view-types.ts";

export const LANE_PAGES: Record<NewsLane, { path: string; title: string; blurb: string; kicker: string }> = {
  AI: { path: "/ai", title: "AI", blurb: "AI outside healthcare", kicker: "Model releases, tools and practice" },
  HEALTHCARE: { path: "/healthcare", title: "Healthcare", blurb: "Healthcare, including healthcare AI and biotech", kicker: "Clinical operations, health tech and biotech" },
  HOME_DESIGN: { path: "/home-design", title: "Home & Design", blurb: "Interior design business, spatial and AI visualization, and trade procurement", kicker: "The trade, the studio and the build" },
};

// Each source keeps one color for its rule and its key entry. A source's color follows its place in the lane's list.
const SOURCE_COLORS = ["#3C6E47", "#2F5D7C", "#B5532E", "#7A4E9B", "#8A7A1F", "#2F6F73", "#A04668", "#6B4F2A"] as const;

export function sourceColor(lane: NewsLane, sourceId: string): string {
  const index = NEWS_SOURCES.filter((s) => s.lane === lane).findIndex((s) => s.id === sourceId);
  return SOURCE_COLORS[(index < 0 ? 0 : index) % SOURCE_COLORS.length];
}
