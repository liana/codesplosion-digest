// Slice 4a: every FEED source in src/config/news-sources.ts, answered with invented items dated relative to the run.
// Atom for Simon Willison, RSS for the rest, a podcast, a stale source, a source with a script link and two that fail.
const hoursAgo = (h) => new Date(Date.now() - h * 36e5);
const daysAgo = (d) => hoursAgo(d * 24);

const rssItem = ({ title, link, summary, date, categories = [] }) =>
  `<item><title>${title}</title>${link ? `<link>${link}</link>` : ""}${summary ? `<description><![CDATA[${summary}]]></description>` : ""}<pubDate>${date.toUTCString()}</pubDate>${categories.map((c) => `<category>${c}</category>`).join("")}</item>`;
const rss = (items) => new Response(`<?xml version="1.0"?><rss version="2.0"><channel><title>Invented feed</title>${items.map(rssItem).join("")}</channel></rss>`, { status: 200, headers: { "content-type": "application/rss+xml" } });
const atom = (entries) =>
  new Response(
    `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>Invented notebook</title>${entries
      .map((e) => `<entry><title>${e.title}</title><link href="${e.link}" rel="alternate"/><published>${e.date.toISOString()}</published><summary type="html">${e.summary}</summary></entry>`)
      .join("")}</feed>`,
    { status: 200, headers: { "content-type": "application/atom+xml" } },
  );
const down = (status) => () => new Response("unavailable", { status });

export const hosts = {
  // AI
  "simonwillison.net": () =>
    atom([
      { title: "Smoke hero: a notebook on agent evals", link: "https://notes.example/agent-evals", date: hoursAgo(2), summary: "&lt;p&gt;Invented note on how to grade an agent run &amp;amp; keep the grader honest.&lt;/p&gt;" },
      { title: "A second note on tool calls", link: "https://notes.example/tool-calls", date: daysAgo(2), summary: "&lt;p&gt;Invented note about tool call retries.&lt;/p&gt;" },
    ]),
  "zapier.com": () =>
    rss([
      { title: "Invented guide to AI inbox triage", link: "https://automation.example/ai-inbox", summary: "<p>How to sort a busy inbox with an assistant.</p>", date: daysAgo(1), categories: ["AI"] },
      { title: "Invented roundup of calendar apps", link: "https://automation.example/calendars", summary: "<p>Not an AI story, so it is filtered out.</p>", date: hoursAgo(1), categories: ["Apps"] },
    ]),
  "claude.com": () => rss([{ title: "Invented product post with no summary", link: "https://lab.example/no-summary", date: daysAgo(3) }]),
  "www.paulmduvall.com": () => rss([{ title: "Invented old essay on build pipelines", link: "https://essays.example/pipelines", summary: "<p>An essay from long ago.</p>", date: daysAgo(45) }]),
  "martinfowler.com": () => atom([{ title: "Invented article on checking agent work", link: "https://patterns.example/checking", date: daysAgo(4), summary: "&lt;p&gt;Invented article on rules and checks for agents.&lt;/p&gt;" }]),
  "hamel.dev": () => rss([{ title: "Invented post on error analysis", link: "https://evals.example/errors", summary: "<p>Invented post on reading failures first.</p>", date: daysAgo(5) }]),
  // Healthcare
  "www.statnews.com": () =>
    rss([
      { title: "Invented report on a hospital scheduling tool", link: "https://health.example/scheduling", summary: "<p>A fictional hospital cut no-shows with text reminders.</p>", date: hoursAgo(5) },
      { title: "Script link that must never render", link: "javascript:alert(1)", summary: "<p>Dropped.</p>", date: hoursAgo(4) },
    ]),
  "techcrunch.com": down(500),
  "rss.beehiiv.com": () => rss([{ title: "Invented weekly reads for health tech", link: "https://nerds.example/weekly", summary: "<p>Links and notes from an invented week in health tech.</p>", date: daysAgo(1) }]),
  // Home & Design
  "idbrief.substack.com": () => rss([{ title: "Invented brief on studio billing", link: "https://brief.example/billing", summary: "<p>How an invented studio bills by phase.</p>", date: hoursAgo(8) }]),
  "feeds.simplecast.com": () =>
    rss([{ title: "Invented episode: showrooms and rugs", link: "https://show.example/episodes/showrooms", summary: "<p>Host talks with a fictional rug maker about trade pricing.</p>", date: hoursAgo(26) }]),
  "www.studiodesigner.com": () => rss([{ title: "Invented post on purchase orders", link: "https://studio.example/purchase-orders", summary: "<p>Tracking orders from quote to delivery.</p>", date: daysAgo(4) }]),
  "feeds.feedburner.com": () => rss([{ title: "Invented photo story on kitchens", link: "https://homes.example/kitchens", summary: "<p>Ten fictional kitchens.</p>", date: daysAgo(2) }]),
  "design-milk.com": () => rss([{ title: "Invented lamp designer profile", link: "https://milk.example/lamp", summary: "<p>A profile of a fictional lamp designer.</p>", date: daysAgo(3) }]),
  "www.archdaily.com": () => rss([{ title: "Invented library renovation", link: "https://arch.example/library", summary: "<p>A fictional library gets a new reading room.</p>", date: daysAgo(5) }]),
  "aec-business.com": down(404),
};
