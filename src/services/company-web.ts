// A company's public face for the dossier: its homepage description and its recent news. Both read through politeFetch,
// one request each, and a failure comes back as a flag so the dossier still renders.
import { parse } from "node-html-parser";
import { z } from "zod";
import { COMPANY_NEWS_FEED, DOSSIER } from "../config/dossier.ts";
import type { CompanyNewsItem as NewsItemSchema } from "../contracts/views.ts";
import { politeFetch } from "../lib/fetch.ts";
import { htmlToText } from "./feeds/text.ts";
import { parseNewsFeed } from "./feeds/parse.ts";

type CompanyNewsItem = z.infer<typeof NewsItemSchema>;

export type WebFetcher = (url: string, init?: RequestInit) => Promise<Response>;

const PAGE_MAX_CHARS = 300_000; // enough for any <head>; a runaway page is cut before parsing
const NEWS_MAX_CHARS = 500_000;
const HOSTNAME = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
// Second-level labels that form a two-level public suffix under a country code: co.uk, com.au, co.jp, ne.jp.
const SECOND_LEVEL = new Set(["co", "com", "org", "net", "ac", "gov", "edu", "ne", "or"]);

// "mail.acme-health.co.uk" gives "acme-health.co.uk". Null for anything that isn't a plain hostname.
export function registrableDomain(domain: string): string | null {
  const host = domain.trim().toLowerCase();
  if (!HOSTNAME.test(host)) return null;
  const labels = host.split(".");
  const tld = labels[labels.length - 1];
  const keep = tld.length === 2 && labels.length > 2 && SECOND_LEVEL.has(labels[labels.length - 2]) ? 3 : 2;
  return labels.slice(-keep).join(".");
}

async function readText(res: Response, max: number): Promise<string> {
  return (await res.text()).slice(0, max);
}

// At most `max` characters, cut at a word with an ellipsis.
function cutAtWord(text: string, max: number): string {
  if (text.length <= max) return text;
  const head = text.slice(0, max);
  return `${head.slice(0, head.lastIndexOf(" ") > 0 ? head.lastIndexOf(" ") : max).replace(/[\s,;:.-]+$/, "")}…`;
}

export type WebsiteResult = { description: string | null; failed: boolean };

// The homepage's <meta name="description"> or og:description as plain text. A site with neither gives a null description
// without failing; a site that can't be read gives a null description and `failed`.
export async function readWebsiteDescription(domain: string, fetcher: WebFetcher = politeFetch): Promise<WebsiteResult> {
  try {
    const res = await fetcher(`https://${domain}/`, { headers: { accept: "text/html" } });
    if (!res.ok) return { description: null, failed: true };
    const root = parse(await readText(res, PAGE_MAX_CHARS));
    const meta = root.querySelector('meta[name="description"]') ?? root.querySelector('meta[property="og:description"]');
    const text = htmlToText(meta?.getAttribute("content") ?? "");
    return { description: text ? cutAtWord(text, DOSSIER.websiteDescriptionMaxChars) : null, failed: false };
  } catch {
    return { description: null, failed: true };
  }
}

const HttpsUrl = z.url({ protocol: /^https$/ });

// Google News titles read "Headline - Publisher". The publisher is the text after the last " - ".
function splitPublisher(title: string): { title: string; source: string } {
  const at = title.lastIndexOf(" - ");
  if (at <= 0 || at + 3 >= title.length) return { title, source: "Google News" };
  return { title: title.slice(0, at).trim(), source: title.slice(at + 3).trim() };
}

export type NewsResult = { items: CompanyNewsItem[]; failed: boolean };

// The newest DOSSIER.newsItems from the company's news feed. A company with no news gives an empty list.
export async function readCompanyNews(companyName: string, fetcher: WebFetcher = politeFetch): Promise<NewsResult> {
  try {
    const res = await fetcher(COMPANY_NEWS_FEED(companyName), { headers: { accept: "application/rss+xml, application/xml, text/xml" } });
    if (!res.ok) return { items: [], failed: true };
    const parsed = parseNewsFeed(await readText(res, NEWS_MAX_CHARS), { max: 20 });
    const items: CompanyNewsItem[] = [];
    for (const p of parsed) {
      if (!p.publishedAt || !HttpsUrl.safeParse(p.url).success) continue;
      items.push({ ...splitPublisher(p.title), url: p.url, publishedAt: p.publishedAt.toISOString() });
      if (items.length === DOSSIER.newsItems) break;
    }
    return { items, failed: false };
  } catch {
    return { items: [], failed: true };
  }
}
