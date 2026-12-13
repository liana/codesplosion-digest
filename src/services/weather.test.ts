import { test } from "node:test";
import assert from "node:assert/strict";
import { parseOpenMeteo, weatherWords } from "./weather.ts";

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
