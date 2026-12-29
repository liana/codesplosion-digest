// The newsletter sources (build plan, Newsletter pages). Add none without the user's approval.
// FEED sources are read in slice 4a; INBOX sources come from the Gmail labels in slice 4b.
import { GMAIL_LABELS } from "./google.ts";

export type NewsSource =
  | { id: string; name: string; lane: "AI" | "HEALTHCARE" | "HOME_DESIGN"; access: "FEED"; url: string; onlyCategories?: readonly string[]; onlyTitleWords?: readonly string[] }
  | { id: string; name: string; lane: "AI" | "HEALTHCARE" | "HOME_DESIGN"; access: "INBOX"; label: string; skipFrom?: readonly string[] };

export const NEWS_SOURCES: readonly NewsSource[] = [
  // AI
  { id: "ai-inbox", name: "AI newsletters", lane: "AI", access: "INBOX", label: GMAIL_LABELS.aiNews },
  { id: "simon-willison", name: "Simon Willison", lane: "AI", access: "FEED", url: "https://simonwillison.net/atom/everything/" },
  { id: "zapier", name: "Zapier", lane: "AI", access: "FEED", url: "https://zapier.com/blog/feeds/latest/", onlyCategories: ["AI"], onlyTitleWords: ["AI", "ChatGPT", "Claude", "GPT", "LLM", "agent", "agents"] }, // AI stories only: its feed carries no categories (Dec 13), so title words match too
  { id: "claude-blog", name: "Claude Blog", lane: "AI", access: "FEED", url: "https://claude.com/blog/rss.xml" },
  { id: "paul-duvall", name: "Paul Duvall", lane: "AI", access: "FEED", url: "https://www.paulmduvall.com/feed" },
  { id: "martin-fowler", name: "Martin Fowler", lane: "AI", access: "FEED", url: "https://martinfowler.com/feed.atom" },
  { id: "hamel-husain", name: "Hamel Husain", lane: "AI", access: "FEED", url: "https://hamel.dev/index.xml" },
  // Healthcare. A newsletter with a feed is read from the feed only, so it never appears twice.
  { id: "healthcare-inbox", name: "Healthcare newsletters", lane: "HEALTHCARE", access: "INBOX", label: GMAIL_LABELS.healthcareNews, skipFrom: ["Health Tech Nerds"] }, // also arrives by feed; read from the feed only. Matched on the From display name
  { id: "healthcare-oop-inbox", name: "Healthcare newsletters (OOP)", lane: "HEALTHCARE", access: "INBOX", label: GMAIL_LABELS.healthcareOop },
  { id: "stat-health-tech", name: "STAT Health Tech", lane: "HEALTHCARE", access: "FEED", url: "https://www.statnews.com/category/health-tech/feed/" },
  { id: "techcrunch-biotech-health", name: "TechCrunch Biotech & Health", lane: "HEALTHCARE", access: "FEED", url: "https://techcrunch.com/category/biotech-health/feed/" },
  { id: "health-tech-nerds", name: "Health Tech Nerds", lane: "HEALTHCARE", access: "FEED", url: "https://rss.beehiiv.com/feeds/oGv2IhXu3d.xml" },
  // Home & Design
  { id: "id-brief", name: "Interior Design Business Brief", lane: "HOME_DESIGN", access: "FEED", url: "https://idbrief.substack.com/feed" },
  { id: "business-of-home-podcast", name: "Business of Home Podcast", lane: "HOME_DESIGN", access: "FEED", url: "https://feeds.simplecast.com/FMUd4fE9" },
  { id: "studio-designer", name: "Studio Designer Blog", lane: "HOME_DESIGN", access: "FEED", url: "https://www.studiodesigner.com/blog/feed/" },
  { id: "houzz", name: "Houzz Blog", lane: "HOME_DESIGN", access: "FEED", url: "https://feeds.feedburner.com/houzz" },
  { id: "design-milk", name: "Design Milk", lane: "HOME_DESIGN", access: "FEED", url: "https://design-milk.com/feed/" },
  { id: "archdaily", name: "ArchDaily", lane: "HOME_DESIGN", access: "FEED", url: "https://www.archdaily.com/feed" },
  { id: "aec-business", name: "AEC Business", lane: "HOME_DESIGN", access: "FEED", url: "https://aec-business.com/feed/" },
];

export const NEWS = {
  staleDays: 30, // a source with nothing published in 30 days is flagged on its page
  itemsPerPage: 60, // newest first; older stored items are not shown, except each source's minPerSource newest
  minPerSource: 3, // every source with stored items shows at least this many, so a quiet one is never crowded off
  keepDays: 60, // stored items older than this are deleted at refresh
  maxPerSource: 30, // newest items stored per source per refresh; busy feeds (a podcast, AEC Business) carry hundreds
  maxFeedBytes: 5_000_000, // a larger response fails that source
} as const;
