// Read limits for a meeting's dossier and its brief input.
export const DOSSIER = {
  threads: 5, // the last 5 email threads per meeting, also the brief's email input
  threadWindowsDays: [30, 90, 365], // widen only when the narrower window finds nothing (decided Dec 11)
  threadTextMaxChars: 6_000, // per thread in the brief input; a longer thread is cut and flagged truncated
  newsItems: 3, // newest items from the company news feed
  websiteDescriptionMaxChars: 300, // the homepage's own meta description, cut at a word
  // Review fixes (Dec 13). Anyone can send an invite, so outside reads are bounded per day and per response.
  maxMeetings: 12, // dossiers built per day, in start order; later meetings are named in the section status
  readConcurrency: 2, // meetings whose facts are read at once; briefs run one at a time
  websiteMaxBytes: 1_000_000, // a homepage larger than this is abandoned mid-stream and shows no description
  newsMaxBytes: 1_000_000, // the company news feed, likewise
} as const;

// Company news: one Google News search feed on the quoted company name (decided Dec 13). Read through politeFetch.
export const COMPANY_NEWS_FEED = (companyName: string) =>
  `https://news.google.com/rss/search?${new URLSearchParams({ q: `"${companyName}"`, hl: "en-US", gl: "US", ceid: "US:en" })}`;
