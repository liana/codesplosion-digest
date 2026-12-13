import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseNewsFeed } from "./parse.ts";
import { htmlToText, summarize } from "./text.ts";

const fixture = (name: string) => readFileSync(new URL(`../../../test/fixtures/feeds/${name}`, import.meta.url), "utf8");
const byTitle = (items: ReturnType<typeof parseNewsFeed>, start: string) => items.find((i) => i.title.startsWith(start))!;

test("RSS items become plain-text titles and summaries with no markup, script or style", () => {
  const items = parseNewsFeed(fixture("rss-mixed.xml"));
  const scribe = byTitle(items, "Clinic network");
  assert.equal(scribe.summary, "Ten clinics tried a voice scribe for visit notes & saved time. Charting dropped by a third.");
  assert.equal(scribe.url, "https://news.example/clinic-voice-scribe");
  assert.equal(scribe.publishedAt?.toISOString(), "2026-12-07T15:00:00.000Z");
  assert.deepEqual(scribe.categories, ["Health Tech"]);
  for (const i of items) assert.doesNotMatch(`${i.title} ${i.summary}`, /<|>|alert\(1\)|color:red/);
});

test("a double-escaped summary is decoded to text, not left as tags", () => {
  const item = byTitle(parseNewsFeed(fixture("rss-mixed.xml")), "Escaped markup");
  assert.equal(item.title, "Escaped markup & double-escaped summary");
  assert.equal(item.summary, "Escaped twice, so tags must not survive.");
});

test("only http and https links are kept; javascript: links are dropped and a permalink guid stands in for a missing link", () => {
  const items = parseNewsFeed(fixture("rss-mixed.xml"));
  assert.equal(items.find((i) => i.title.startsWith("Link with a script scheme")), undefined);
  assert.equal(byTitle(items, "Permalink only").url, "https://news.example/from-guid");
  assert.ok(items.every((i) => /^https?:\/\//.test(i.url)));
});

test("a summary falls back to content:encoded, drops the plugin's 'appeared first on' line and keeps paragraphs apart", () => {
  const items = parseNewsFeed(fixture("rss-mixed.xml"));
  assert.equal(byTitle(items, "Body only in content").summary, "Heading First paragraph. Second paragraph.");
  assert.equal(byTitle(items, "Posted by a plugin").summary, "Short body about a plugin.");
});

test("Atom entries parse: alternate link, published or updated date, html summary or content, category terms", () => {
  const items = parseNewsFeed(fixture("atom.xml"));
  assert.equal(items.length, 2);
  assert.equal(items[0].title, "Prompt caching & long contexts");
  assert.equal(items[0].url, "https://notes.example/2026/prompt-caching/");
  assert.equal(items[0].summary, "A note on how caching changes the cost of long prompts.");
  assert.equal(items[0].publishedAt?.toISOString(), "2026-12-08T10:00:00.000Z");
  assert.deepEqual(items[0].categories, ["llms", "ai"]);
  assert.equal(items[1].summary, "Body from content.");
  assert.equal(items[1].publishedAt?.toISOString(), "2026-12-06T08:30:00.000Z");
});

test("a podcast episode keeps its title and summary and links to the episode", () => {
  const [ep] = parseNewsFeed(fixture("podcast.xml"));
  assert.equal(ep.title, "Why showrooms are changing, plus a visit with a rug maker");
  assert.equal(ep.url, "https://show.example/episodes/showrooms-are-changing");
  assert.match(ep.summary, /^Host Dana Example talks with a fictional rug maker/);
});

test("a long summary ends on a sentence inside the limit, or on a word with an ellipsis", () => {
  const long = parseNewsFeed(fixture("rss-mixed.xml")).find((i) => i.title === "A very long summary")!;
  assert.ok(long.summary.length <= 320);
  assert.match(long.summary, /readers\.$|detail\.$|limit\.$/);
  assert.doesNotMatch(long.summary, /never shown/);
  const words = summarize("word ".repeat(200));
  assert.ok(words.length <= 321);
  assert.ok(words.endsWith("…"));
});

test("text that is not a feed throws so the source can be named as failed", () => {
  assert.throws(() => parseNewsFeed("<html><body>Not a feed</body></html>"), /Not an RSS or Atom feed/);
});

test("htmlToText reads attribute-carrying nodes and decodes entities", () => {
  assert.equal(htmlToText({ "#text": "Fish &amp; chips", "@type": "html" }), "Fish & chips");
  assert.equal(htmlToText(undefined), "");
});

const rss = (items: string) => `<?xml version="1.0"?><rss version="2.0"><channel><title>T</title>${items}</channel></rss>`;
const item = (title: string, extra = "") => `<item><title>${title}</title><link>https://news.example/${encodeURIComponent(title.slice(0, 20))}</link>${extra}</item>`;

test("a title and description of 50,000 escaped '<a' repeats parse in under 200 ms", () => {
  const bomb = "&lt;a".repeat(50_000);
  const start = performance.now();
  const items = parseNewsFeed(rss(item(bomb, `<description>${bomb}</description><pubDate>Mon, 07 Dec 2026 10:00:00 GMT</pubDate>`)));
  assert.ok(performance.now() - start < 200, `took ${performance.now() - start} ms`);
  assert.equal(items.length, 1);
  assert.ok(items[0].title.length <= 1_000);
});

test("htmlToText stays linear on unclosed tags and CDATA markers", () => {
  const start = performance.now();
  htmlToText("<a".repeat(10_000));
  htmlToText("<![CDATA[".repeat(2_000)); // a body is cut to 20,000 characters before this runs
  assert.ok(performance.now() - start < 200);
});

test("titles are cut to 1,000 characters and bodies to 20,000 before text work", () => {
  const [i] = parseNewsFeed(rss(item("x".repeat(5_000), `<description>${"word ".repeat(20_000)}</description>`)));
  assert.equal(i.title.length, 1_000);
  assert.ok(i.summary.length <= 321);
});

test("only the newest max items get text work", () => {
  const xml = rss([1, 2, 3, 4].map((d) => item(`Post ${d}`, `<pubDate>Mon, 0${d} Dec 2026 10:00:00 GMT</pubDate>`)).join(""));
  assert.deepEqual(parseNewsFeed(xml, { max: 2 }).map((i) => i.title), ["Post 4", "Post 3"]);
});

test("escaped markup in a title stays as text", () => {
  const [i] = parseNewsFeed(rss(item("Using &lt;div&gt; in HTML")));
  assert.equal(i.title, "Using <div> in HTML");
});

test("named zones JS rejects (CET, BST) parse to the right instant", () => {
  const dates = parseNewsFeed(rss(item("Berlin post", "<pubDate>Mon, 07 Dec 2026 10:00:00 CET</pubDate>") + item("London post", "<pubDate>Mon, 07 Jul 2026 10:00:00 BST</pubDate>")));
  assert.deepEqual(dates.map((d) => d.publishedAt?.toISOString()).sort(), ["2026-07-07T09:00:00.000Z", "2026-12-07T09:00:00.000Z"]);
});

test("onlyTitleWords keeps uncategorized items whose title has a whole word from the list", () => {
  const item = (title: string, n: number) => `<item><title>${title}</title><link>https://zapier.example/p${n}</link><pubDate>Thu, 10 Dec 2026 10:00:00 GMT</pubDate><description>Invented.</description></item>`;
  const xml = `<?xml version="1.0"?><rss version="2.0"><channel><title>Invented</title>${[
    item("How AI agents triage an inbox", 1),
    item("Five spreadsheet tips", 2),
    item("Said the maintainer: no", 3), // "ai" inside a word never matches
    item("Using Claude for meeting notes", 4),
  ].join("")}</channel></rss>`;
  const titles = parseNewsFeed(xml, { onlyCategories: ["AI"], onlyTitleWords: ["AI", "Claude"] }).map((i) => i.title).sort();
  assert.deepEqual(titles, ["How AI agents triage an inbox", "Using Claude for meeting notes"]);
});
