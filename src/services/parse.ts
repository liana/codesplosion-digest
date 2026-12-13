// RSS 2.0 items for the horoscope reader. Pure.
import { XMLParser } from "fast-xml-parser";

export type FeedItem = { title: string; publishedAt: Date | null; contentHtml: string };

const parser = new XMLParser({
  ignoreAttributes: false,
  stopNodes: ["*.title", "*.description", "*.content:encoded"],
  processEntities: true,
  htmlEntities: true,
});

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#8211": "–", "#8212": "—", "#8217": "’", "#8216": "‘", "#8220": "“", "#8221": "”", "#8230": "…", "#038": "&", "#39": "'" };

function decodeOnce(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
      const known = ENTITIES[e.toLowerCase()];
      if (known) return known;
      if (!e.startsWith("#")) return m;
      const code = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
      return Number.isInteger(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m; // out of range stays as written
    })
    .replace(/\s+/g, " ")
    .trim();
}

export function stripHtml(raw: unknown): string {
  if (typeof raw !== "string") return raw == null ? "" : String((raw as { "#text"?: string })["#text"] ?? "");
  const once = decodeOnce(raw);
  return /&(#x?[0-9a-f]+|[a-z]+);/i.test(once) ? decodeOnce(once) : once; // some feeds double-escape ("&amp;amp;")
}

export function parseFeedDate(raw: unknown): Date | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const d = new Date(raw.trim());
  return Number.isNaN(d.getTime()) ? null : d;
}

const arr = <T,>(v: T | T[] | undefined): T[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

export function parseFeed(xml: string): FeedItem[] {
  const doc = parser.parse(xml) as { rss?: { channel?: { item?: Record<string, unknown> | Record<string, unknown>[] } } };
  if (!doc.rss?.channel) throw new Error("Not an RSS feed.");
  return arr(doc.rss.channel.item)
    .map((it) => ({
      title: stripHtml(it.title),
      publishedAt: parseFeedDate(it.pubDate),
      contentHtml: String(it["content:encoded"] ?? "").replace(/^<!\[CDATA\[|\]\]>$/g, ""),
    }))
    .filter((i) => i.title);
}
