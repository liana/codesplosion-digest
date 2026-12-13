// Astrostyle (The AstroTwins): the Virgo reading from the newest dated daily post.
import { HOROSCOPE } from "../config/context-sources.ts";
import { politeFetch } from "../lib/fetch.ts";
import { parseFeed, stripHtml, type FeedItem } from "./parse.ts";

export type Reading = { text: string; postedAt: Date };

// Weekend posts cover two days, so a post stays current for 50 hours.
export function virgoFromAstrostyle(items: FeedItem[], now = new Date()): Reading | null {
  const daily = items
    .filter((i) => /^daily horoscopes? for /i.test(i.title) && i.publishedAt && now.getTime() - i.publishedAt.getTime() < 50 * 36e5)
    .sort((a, b) => b.publishedAt!.getTime() - a.publishedAt!.getTime())[0];
  if (!daily) return null;
  const html = daily.contentHtml;
  const start = html.search(/<h3[^>]*>\s*Virgo\b[^<]*daily horoscope/i);
  if (start === -1) return null;
  const afterHeading = html.slice(html.indexOf("</h3>", start) + 5);
  const end = afterHeading.search(/<h3|<figure/i);
  const text = stripHtml((end === -1 ? afterHeading : afterHeading.slice(0, end)).match(/<p[\s\S]*?<\/p>/gi)?.join(" ") ?? "");
  return text ? { text, postedAt: daily.publishedAt! } : null;
}

// The banner shows the opening; "Read more" goes to the full reading.
export function firstSentences(text: string, n: number = HOROSCOPE.openingSentences): string {
  const parts = text.match(/[^.!?]+[.!?]+["”’]?(\s|$)/g) ?? [text];
  return parts.slice(0, n).join("").trim();
}

export async function fetchHoroscope(now = new Date()): Promise<{ text: string; url: string }> {
  const res = await politeFetch(HOROSCOPE.feedUrl);
  if (!res.ok) throw new Error(`Astrostyle answered ${res.status}.`);
  const reading = virgoFromAstrostyle(parseFeed(await res.text()), now);
  if (!reading) throw new Error("No current Virgo reading in the feed.");
  return { text: firstSentences(reading.text), url: HOROSCOPE.readMoreUrl };
}
