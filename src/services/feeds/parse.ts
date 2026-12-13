// RSS 2.0 and Atom to news items. Pure: no fetching, no database.
import { XMLParser } from "fast-xml-parser";
import { safeLink } from "../../lib/safe-url.ts";
import { parseItemDate } from "./dates.ts";
import { BODY_MAX_CHARS, clip, htmlToText, plainText, summarize, TITLE_MAX_CHARS } from "./text.ts";

export type ParsedItem = { url: string; title: string; summary: string; publishedAt: Date | null; categories: string[] };

type Node = Record<string, unknown>;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  stopNodes: ["*.title", "*.description", "*.summary", "*.content:encoded", "*.content"], // HTML inside these stays raw for node-html-parser
  processEntities: true,
  htmlEntities: true,
});

const arr = <T,>(v: T | T[] | undefined): T[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const text = (v: unknown): string => (typeof v === "string" ? v : typeof v === "object" && v !== null ? String((v as Node)["#text"] ?? "") : v == null ? "" : String(v)).trim();

function rssLink(it: Node): string | null {
  const link = safeLink(text(it.link));
  if (link) return link;
  const guid = it.guid as Node | string | undefined;
  const permalink = typeof guid === "object" ? guid["@isPermaLink"] !== "false" : true;
  return permalink ? safeLink(text(guid)) : null;
}

function atomLink(e: Node): string | null {
  const links = arr(e.link as Node | Node[] | undefined);
  const best = links.find((l) => !l["@rel"] || l["@rel"] === "alternate") ?? links[0];
  return safeLink(best ? text(best["@href"]) : null);
}

export type ParseOptions = {
  onlyCategories?: readonly string[]; // keep only items in one of these categories, or
  onlyTitleWords?: readonly string[]; // whose title has one of these whole words (case-insensitive)
  max?: number; // keep only the newest this many, chosen before any text work
};

// Atom marks an escaped-HTML title with type="html"; any other title is text and keeps its angle brackets.
const titleText = (title: unknown): string => {
  const clipped = clip(title, TITLE_MAX_CHARS);
  const type = typeof title === "object" && title !== null ? (title as Node)["@type"] : undefined;
  return type === "html" || type === "xhtml" ? htmlToText(clipped) : plainText(clipped);
};

const CATEGORY_MAX_CHARS = 200;
const NO_DATE = -8.64e15; // the earliest time a Date holds

// A feed with neither <rss><channel> nor <feed> throws, so the caller can name the source as failed.
// Dates, categories and the item cap are settled on the raw fields; titles and bodies become text only for the survivors.
export function parseNewsFeed(xml: string, opts: ParseOptions = {}): ParsedItem[] {
  const doc = parser.parse(xml) as { rss?: { channel?: { item?: Node | Node[] } }; feed?: { entry?: Node | Node[] } };
  const raw: { link: string | null; it: Node; date: unknown; body: unknown; cats: unknown[] }[] = [];
  if (doc.rss?.channel) {
    for (const it of arr(doc.rss.channel.item)) {
      raw.push({ link: rssLink(it), it, date: it.pubDate ?? it["dc:date"], body: it.description || it["content:encoded"], cats: arr(it.category as unknown) });
    }
  } else if (doc.feed) {
    for (const it of arr(doc.feed.entry)) {
      raw.push({ link: atomLink(it), it, date: it.published ?? it.updated, body: it.summary || it.content, cats: arr(it.category as Node | Node[] | undefined).map((c) => c["@term"] ?? c) });
    }
  } else {
    throw new Error("Not an RSS or Atom feed.");
  }
  const wanted = opts.onlyCategories?.map((c) => c.toLowerCase());
  const words = opts.onlyTitleWords?.length ? new RegExp(`\\b(${opts.onlyTitleWords.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`, "i") : null;
  const filtered = Boolean(wanted || words);
  const keep = (cats: string[], title: string) =>
    !filtered || Boolean(wanted && cats.some((c) => wanted.includes(c.toLowerCase()))) || Boolean(words && words.test(title));
  const kept = raw
    .map((r) => ({ ...r, categories: r.cats.map((c) => plainText(clip(c, CATEGORY_MAX_CHARS))).filter(Boolean), publishedAt: parseItemDate(text(r.date)) }))
    .filter((r) => r.link && r.it.title && keep(r.categories, titleText(r.it.title)));
  // Newest first, undated last, so a cap keeps the items that can be stored.
  kept.sort((a, b) => (b.publishedAt?.getTime() ?? NO_DATE) - (a.publishedAt?.getTime() ?? NO_DATE));
  return kept
    .slice(0, opts.max ?? kept.length)
    .map((r) => ({ url: r.link!, title: titleText(r.it.title), summary: summarize(clip(r.body, BODY_MAX_CHARS)), publishedAt: r.publishedAt, categories: r.categories }))
    .filter((i) => i.title);
}
