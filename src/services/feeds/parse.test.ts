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
