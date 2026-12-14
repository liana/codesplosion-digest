// Slice 3b: invented company sites on .example hosts, and a Google News search feed. Northwind has a meta description and two news items,
// Larkspur has only an og:description and no news.
const html = (head) => new Response(`<!doctype html><html><head><title>Invented site</title>${head}</head><body><h1>Welcome</h1></body></html>`, { status: 200, headers: { "content-type": "text/html" } });

const hoursAgo = (h) => new Date(Date.now() - h * 3_600_000).toUTCString();
const item = (title, link, hours) => `<item><title>${title}</title><link>${link}</link><pubDate>${hoursAgo(hours)}</pubDate></item>`;
const rss = (items) => new Response(`<?xml version="1.0"?><rss version="2.0"><channel><title>Invented news search</title>${items.join("")}</channel></rss>`, { status: 200, headers: { "content-type": "application/rss+xml" } });

const NEWS = {
  "Northwind Health": [
    item("Northwind Health opens third Worcester clinic - Worcester Business Notes", "https://news.example/northwind-clinic", 100),
    item("Regional clinics expand telehealth hours - Boston Health Daily", "https://news.example/telehealth", 300),
  ],
};

export const hosts = {
  "northwindhealth.example": () => html('<meta name="description" content="Community clinics across New England, with same-week appointments &amp; sliding-scale fees.">'),
  "larkspurlabs.example": () => html('<meta property="og:description" content="Larkspur Labs builds lab-scheduling software for research universities.">'),
  "news.google.com": (url) => {
    const company = (url.searchParams.get("q") ?? "").replaceAll('"', "");
    return rss(NEWS[company] ?? []);
  },
};
