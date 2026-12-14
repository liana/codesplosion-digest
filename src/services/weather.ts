// Open-Meteo: current temperature and today's range, in the configured unit.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { WEATHER } from "../config/context-sources.ts";
import { politeFetch } from "../lib/fetch.ts";
import type { Weather } from "../lib/view-types.ts";

export type Coords = { lat: number; lon: number };

const City = z.object({ name: z.string().trim().min(1), lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) });
export type City = z.infer<typeof City>;

// The user's own fallback city from private/, or the config default when the file is missing.
export function loadFallbackCity(file: string = path.join(process.cwd(), WEATHER.fallbackCityFile)): City {
  if (!existsSync(/* turbopackIgnore: true */ file)) return WEATHER.fallbackCity;
  try {
    return City.parse(JSON.parse(readFileSync(/* turbopackIgnore: true */ file, "utf8")));
  } catch {
    throw new Error(`${WEATHER.fallbackCityFile} isn't valid. It should look like {"name": "Town, ST", "lat": 42.4, "lon": -71.2}.`);
  }
}

// WMO weather codes in plain words.
export function weatherWords(code: number): string {
  if (code === 0) return "Clear";
  if (code === 1) return "Mostly clear";
  if (code === 2) return "Partly cloudy";
  if (code === 3) return "Overcast";
  if (code === 45 || code === 48) return "Fog";
  if (code >= 51 && code <= 57) return "Drizzle";
  if (code >= 61 && code <= 65) return code === 65 ? "Heavy rain" : "Rain";
  if (code === 66 || code === 67) return "Freezing rain";
  if (code >= 71 && code <= 75) return code === 75 ? "Heavy snow" : "Snow";
  if (code === 77) return "Snow grains";
  if (code >= 80 && code <= 82) return "Rain showers";
  if (code === 85 || code === 86) return "Snow showers";
  if (code >= 95) return "Thunderstorm";
  return "Unsettled";
}

const Response = z.object({
  current: z.object({ temperature_2m: z.number(), weather_code: z.number() }),
  daily: z.object({ temperature_2m_max: z.array(z.number()).min(1), temperature_2m_min: z.array(z.number()).min(1) }),
});

export function parseOpenMeteo(json: unknown, usedFallbackCity: boolean, cityName: string = WEATHER.fallbackCity.name): Weather {
  const r = Response.parse(json);
  return {
    place: usedFallbackCity ? cityName : "Your location",
    usedFallbackCity,
    unit: WEATHER.unit,
    now: Math.round(r.current.temperature_2m),
    high: Math.round(r.daily.temperature_2m_max[0]),
    low: Math.round(r.daily.temperature_2m_min[0]),
    condition: weatherWords(r.current.weather_code),
  };
}

// With no coordinates the fallback city is used.
export async function fetchWeather(coords?: Coords, city: () => City = loadFallbackCity): Promise<Weather> {
  const fallback = coords ? null : city();
  const c = coords ?? { lat: fallback!.lat, lon: fallback!.lon };
  const q = new URLSearchParams({
    latitude: String(c.lat),
    longitude: String(c.lon),
    current: "temperature_2m,weather_code",
    daily: "temperature_2m_max,temperature_2m_min",
    temperature_unit: WEATHER.unit === "F" ? "fahrenheit" : "celsius",
    timezone: "auto",
    forecast_days: "1",
  });
  const res = await politeFetch(`${WEATHER.url}?${q}`);
  if (!res.ok) throw new Error(`Open-Meteo answered ${res.status}.`);
  return parseOpenMeteo(await res.json(), fallback !== null, fallback?.name);
}
