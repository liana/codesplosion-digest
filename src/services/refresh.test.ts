import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { tempDb } from "../../test/db.ts";
import { refreshContext } from "./refresh.ts";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

const feedXml = (now: Date) =>
  readFileSync(new URL("../../test/fixtures/astrostyle-sample.xml", import.meta.url), "utf8").replace("Sun, 08 Nov 2026 10:00:00 +0000", now.toUTCString());
const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });

function stubSources(now: Date, down: string[] = []) {
  const hits: Record<string, number> = {};
  globalThis.fetch = (async (input: URL | string) => {
    const host = new URL(String(input)).hostname;
    hits[host] = (hits[host] ?? 0) + 1;
    if (down.includes(host)) return new Response("down", { status: 500 });
    if (host === "api.open-meteo.com") return json({ current: { temperature_2m: 20, weather_code: 0 }, daily: { temperature_2m_max: [25], temperature_2m_min: [15] } });
    if (host === "www.onestoicquote.com") return json({ quote: "Steady work.", author: "A. Tester", id: "q0", tradition: "stoic" });
    if (host === "astrostyle.com") return new Response(feedXml(now), { status: 200 });
    throw new Error(`unexpected host ${host}`);
  }) as typeof fetch;
  return hits;
}

test("a refresh writes one finished RefreshRun and caches the quote and horoscope once per day", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const now = new Date(2026, 10, 8, 12, 0);
    const hits = stubSources(now);
    const banner = await refreshContext(db, now);
    assert.equal(banner.weather?.condition, "Clear");
    assert.equal(banner.quote?.author, "A. Tester");
    assert.match(banner.horoscope?.text ?? "", /^Invented sample reading/);
    assert.deepEqual(banner.status.failures, []);
    const runs = await db.refreshRun.findMany();
    assert.equal(runs.length, 1);
    assert.ok(runs[0].finishedAt);

    await refreshContext(db, now); // same day: weather again, quote and horoscope from the cache
    assert.deepEqual([hits["api.open-meteo.com"], hits["www.onestoicquote.com"], hits["astrostyle.com"]], [2, 1, 1]);
    assert.equal(await db.dailyContent.count(), 2);
  } finally {
    await cleanup();
  }
});

test("a failed source is named in plain words and the rest still load", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const now = new Date(2026, 10, 8, 12, 0);
    stubSources(now, ["api.open-meteo.com", "astrostyle.com"]);
    const banner = await refreshContext(db, now);
    assert.equal(banner.weather, null);
    assert.equal(banner.horoscope, null);
    assert.equal(banner.quote?.text, "Steady work.");
    assert.deepEqual(banner.status.failures.map((f) => f.source).sort(), ["Astrostyle", "Open-Meteo"]);
    assert.match(banner.status.failures.find((f) => f.source === "Open-Meteo")?.message ?? "", /^Weather didn't load from Open-Meteo\. Refresh to try again\.$/);
    assert.ok((await db.refreshRun.findFirstOrThrow()).finishedAt);
  } finally {
    await cleanup();
  }
});
