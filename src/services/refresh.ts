// One banner refresh: weather every time, quote and horoscope once per day. Writes a RefreshRun with its failures.
import type { Db } from "../lib/db.ts";
import type { Banner, SourceFailure } from "../lib/view-types.ts";
import { HOROSCOPE } from "../config/context-sources.ts";
import { MOOD_HISTORY_WEEKS } from "../config/mood.ts";
import { dayKey } from "../lib/dates.ts";
import { bannerDefaultExpanded } from "../lib/workday.ts";
import { fetchHoroscope } from "./horoscope.ts";
import { getMoodDay, getMoodHistory } from "./mood.ts";
import { fetchQuote } from "./quote.ts";
import { fetchWeather, type Coords } from "./weather.ts";

type Kind = "QUOTE" | "HOROSCOPE";

const fail = (source: string, what: string): SourceFailure => ({ source, message: `${what} didn't load from ${source}. Refresh to try again.` });

// Today's cached text, or fetch it once and keep it for the rest of the day.
async function dailyContent(
  db: Db,
  date: string,
  kind: Kind,
  get: () => Promise<{ text: string; author?: string; url?: string }>,
): Promise<{ text: string; author?: string; url?: string } | null> {
  const cached = await db.dailyContent.findUnique({ where: { date_kind: { date, kind } } });
  if (cached) return { text: cached.text, author: cached.author ?? undefined, url: cached.url ?? undefined };
  const fresh = await get();
  // Upsert, so two overlapping refreshes never fail on the unique (date, kind) row.
  await db.dailyContent.upsert({
    where: { date_kind: { date, kind } },
    create: { date, kind, text: fresh.text, author: fresh.author, url: fresh.url },
    update: {},
  });
  return fresh;
}

async function cachedOnly(db: Db, date: string, kind: Kind) {
  const row = await db.dailyContent.findUnique({ where: { date_kind: { date, kind } } });
  return row ? { text: row.text, author: row.author ?? undefined, url: row.url ?? undefined } : null;
}

type Parts = { weather: Banner["weather"]; quote: Banner["quote"]; horoscope: Banner["horoscope"] };

function shape(quote: Awaited<ReturnType<typeof cachedOnly>>, horoscope: Awaited<ReturnType<typeof cachedOnly>>): Pick<Parts, "quote" | "horoscope"> {
  return {
    quote: quote ? { text: quote.text, author: quote.author ?? "Unknown" } : null,
    horoscope: horoscope ? { sign: "Virgo", text: horoscope.text, url: horoscope.url ?? HOROSCOPE.readMoreUrl, credit: "Astrostyle" } : null,
  };
}

async function lastContextRun(db: Db) {
  return db.refreshRun.findFirst({ where: { scope: "CONTEXT", finishedAt: { not: null } }, orderBy: { finishedAt: "desc" } });
}

// The banner as it stands: mood and cached text from the database, weather only when a refresh just fetched it.
export async function getBanner(db: Db, now: Date, weather: Banner["weather"] = null): Promise<Banner> {
  const date = dayKey(now);
  const [today, history, quote, horoscope, run] = await Promise.all([
    getMoodDay(db, date),
    getMoodHistory(db, date, MOOD_HISTORY_WEEKS.desktop),
    cachedOnly(db, date, "QUOTE"),
    cachedOnly(db, date, "HOROSCOPE"),
    lastContextRun(db),
  ]);
  return {
    weather,
    ...shape(quote, horoscope),
    today,
    history,
    defaultExpanded: bannerDefaultExpanded(now, today),
    status: {
      scope: "CONTEXT",
      refreshedAt: run?.finishedAt?.toISOString() ?? null,
      failures: ((run?.failures as SourceFailure[] | undefined) ?? []),
    },
  };
}

export async function refreshContext(db: Db, now: Date, coords?: Coords): Promise<Banner> {
  const date = dayKey(now);
  const run = await db.refreshRun.create({ data: { scope: "CONTEXT", date, startedAt: now } });
  const failures: SourceFailure[] = [];
  let weather: Banner["weather"] = null;
  try {
    [weather] = await Promise.all([
      fetchWeather(coords).catch(() => (failures.push(fail("Open-Meteo", "Weather")), null)),
      dailyContent(db, date, "QUOTE", fetchQuote).catch(() => (failures.push(fail("stoic-quotes.com", "The quote")), null)),
      dailyContent(db, date, "HOROSCOPE", async () => {
        const h = await fetchHoroscope(now);
        return { text: h.text, url: h.url };
      }).catch(() => (failures.push(fail("Astrostyle", "The horoscope")), null)),
    ]);
  } finally {
    await db.refreshRun.update({ where: { id: run.id }, data: { finishedAt: new Date(), failures } });
  }
  return getBanner(db, now, weather);
}
