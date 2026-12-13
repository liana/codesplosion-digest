// RSS 2.0 and Atom to news items. Pure: no fetching, no database.
import { XMLParser } from "fast-xml-parser";
import { safeLink } from "../../lib/safe-url.ts";
import { parseFeedDate } from "../parse.ts";
import { htmlToText, summarize } from "./text.ts";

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

// A feed with neither <rss><channel> nor <feed> throws, so the caller can name the source as failed.
export function parseNewsFeed(xml: string): ParsedItem[] {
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
  return raw
    .map(({ link, it, date, body, cats }) => ({
      url: link ?? "",
      title: htmlToText(it.title),
      summary: summarize(body),
      publishedAt: parseFeedDate(text(date)),
      categories: cats.map((c) => htmlToText(c)).filter(Boolean),
    }))
    .filter((i) => i.url && i.title);
}
