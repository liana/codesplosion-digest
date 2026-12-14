// Read limits for a meeting's dossier and its brief input.
export const DOSSIER = {
  threads: 5, // the last 5 email threads per meeting, also the brief's email input
  threadWindowsDays: [30, 90, 365], // widen only when the narrower window finds nothing (decided Dec 11)
  threadTextMaxChars: 6_000, // per thread in the brief input; a longer thread is cut and flagged truncated
  newsItems: 3, // newest items from the company news feed
  websiteDescriptionMaxChars: 300, // the homepage's own meta description, cut at a word
} as const;

// Company news: one Google News search feed on the quoted company name (decided Dec 13). Read through politeFetch.
export const COMPANY_NEWS_FEED = (companyName: string) =>
  `https://news.google.com/rss/search?${new URLSearchParams({ q: `"${companyName}"`, hl: "en-US", gl: "US", ceid: "US:en" })}`;
