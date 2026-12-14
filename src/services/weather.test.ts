import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadFallbackCity, parseOpenMeteo, weatherWords } from "./weather.ts";

test("weather codes become plain words", () => {
  assert.equal(weatherWords(0), "Clear");
  assert.equal(weatherWords(2), "Partly cloudy");
  assert.equal(weatherWords(73), "Snow");
  assert.equal(weatherWords(75), "Heavy snow");
  assert.equal(weatherWords(95), "Thunderstorm");
});

test("an Open-Meteo answer maps to the Weather contract, and the fallback city is flagged", () => {
  const json = { current: { temperature_2m: 33.6, weather_code: 71 }, daily: { temperature_2m_max: [38.2], temperature_2m_min: [27.4] } };
  const w = parseOpenMeteo(json, true);
  assert.deepEqual(w, { place: "Boston, MA", usedFallbackCity: true, unit: "F", now: 34, high: 38, low: 27, condition: "Snow" });
  assert.equal(parseOpenMeteo(json, false).usedFallbackCity, false);
  assert.throws(() => parseOpenMeteo({}, true));
});

test("the fallback city comes from the private file, the config default when it is missing, and a bad file names itself", () => {
  const dir = mkdtempSync(join(tmpdir(), "city-"));
  assert.deepEqual(loadFallbackCity(join(dir, "missing.json")), { name: "Boston, MA", lat: 42.36, lon: -71.06 });
  writeFileSync(join(dir, "city.json"), JSON.stringify({ name: "Invented Town, ST", lat: 40.1, lon: -70.2 }));
  assert.deepEqual(loadFallbackCity(join(dir, "city.json")), { name: "Invented Town, ST", lat: 40.1, lon: -70.2 });
  writeFileSync(join(dir, "bad.json"), JSON.stringify({ name: "Nowhere", lat: 400 }));
  assert.throws(() => loadFallbackCity(join(dir, "bad.json")), /fallback-city\.json isn't valid/);
});
