import { test } from "node:test";
import assert from "node:assert/strict";
import { DOSSIER } from "../config/dossier.ts";
import { readCompanyNews, readWebsiteDescription, websiteDomain } from "./company-web.ts";

const html = (head: string, status = 200) => new Response(`<html><head>${head}</head><body></body></html>`, { status });
const hours = (h: number) => new Date(Date.now() - h * 3_600_000).toUTCString();
const feed = (items: string) => new Response(`<?xml version="1.0"?><rss version="2.0"><channel><title>t</title>${items}</channel></rss>`);
const item = (title: string, link: string, h: number | null) => `<item><title>${title}</title><link>${link}</link>${h === null ? "" : `<pubDate>${hours(h)}</pubDate>`}</item>`;

test("the registrable domain drops subdomains and keeps a country suffix", () => {
  assert.equal(websiteDomain("mail.acme.example"), "acme.example");
  assert.equal(websiteDomain("ACME.example"), "acme.example");
  assert.equal(websiteDomain("mail.acme-health.co.uk"), "acme-health.co.uk");
  assert.equal(websiteDomain("localhost"), null);
  assert.equal(websiteDomain("a b.example"), null);
  assert.equal(websiteDomain("acme.example/path"), null);
});

test("the website description comes from the meta description, then og:description, as plain text", async () => {
  const seen: string[] = [];
  const meta = await readWebsiteDescription("acme.example", async (url) => (seen.push(url), html('<meta name="description" content="We build &amp; ship <b>clinic</b> software.">')));
  assert.deepEqual(meta, { description: "We build & ship clinic software.", failed: false });
  assert.deepEqual(seen, ["https://acme.example/"]);
  const og = await readWebsiteDescription("acme.example", async () => html('<meta property="og:description" content="From the open graph.">'));
  assert.equal(og.description, "From the open graph.");
  const both = await readWebsiteDescription("acme.example", async () => html('<meta property="og:description" content="OG"><meta name="description" content="Plain">'));
  assert.equal(both.description, "Plain");
});

test("a long description is cut at a word, and a page with none gives null without failing", async () => {
  const long = "alpha ".repeat(100).trim();
  const cut = await readWebsiteDescription("acme.example", async () => html(`<meta name="description" content="${long}">`));
  assert.ok(cut.description && cut.description.length <= DOSSIER.websiteDescriptionMaxChars + 1);
  assert.match(cut.description, /alpha…$/);
  assert.deepEqual(await readWebsiteDescription("acme.example", async () => html("<title>x</title>")), { description: null, failed: false });
});

test("a site that fails or errors gives a null description and the failed flag, never a throw", async () => {
  assert.deepEqual(await readWebsiteDescription("acme.example", async () => html("", 503)), { description: null, failed: true });
  assert.deepEqual(await readWebsiteDescription("acme.example", async () => { throw new Error("down"); }), { description: null, failed: true });
});

test("news keeps the newest few https items, with the publisher split from the title", async () => {
  const seen: string[] = [];
  const result = await readCompanyNews("Acme Health", async (url) => (seen.push(url), feed([
    item("Old story - Old Paper", "https://news.example/old", 500),
    item("Newest story - The Daily Example", "https://news.example/new", 1),
    item("Plain http story - Paper", "http://news.example/http", 2),
    item("No date story - Paper", "https://news.example/nodate", null),
    item("Middle story - Metro Weekly", "https://news.example/mid", 50),
    item("Second middle - Metro Weekly", "https://news.example/mid2", 60),
  ].join(""))));
  assert.equal(result.failed, false);
  assert.deepEqual(result.items.map((i) => [i.title, i.source, i.url]), [
    ["Newest story", "The Daily Example", "https://news.example/new"],
    ["Middle story", "Metro Weekly", "https://news.example/mid"],
    ["Second middle", "Metro Weekly", "https://news.example/mid2"],
  ]);
  assert.equal(result.items.length, DOSSIER.newsItems);
  assert.match(seen[0], /^https:\/\/news\.google\.com\/rss\/search\?q=%22Acme\+Health%22/);
});

test("a company with no news gets none, and a feed that fails is flagged", async () => {
  assert.deepEqual(await readCompanyNews("Acme", async () => feed("")), { items: [], failed: false });
  assert.deepEqual(await readCompanyNews("Acme", async () => new Response("", { status: 500 })), { items: [], failed: true });
  assert.deepEqual(await readCompanyNews("Acme", async () => new Response("not a feed")), { items: [], failed: true });
  assert.equal((await readCompanyNews("Acme", async () => feed(item("Headline without a publisher", "https://news.example/x", 1)))).items[0].source, "Google News");
});

test("a homepage or news feed past its byte cap is abandoned: no description, no news", async () => {
  const big = (prefix: string) => new Response(new ReadableStream({ pull(c) { c.enqueue(new TextEncoder().encode(prefix + "x".repeat(100_000))); prefix = ""; } }));
  const site = await readWebsiteDescription("acme.example", async () => big('<meta name="description" content="Early words">'));
  assert.deepEqual(site, { description: null, failed: true });
  const news = await readCompanyNews("Acme", async () => big(`<rss version="2.0"><channel>${item("A story - Paper", "https://news.example/a", 1)}`));
  assert.deepEqual(news, { items: [], failed: true });
});
