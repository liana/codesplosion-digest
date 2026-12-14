// Sources for the context banner. Each is called at most once per refresh.
export const WEATHER = {
  url: "https://api.open-meteo.com/v1/forecast",
  unit: "F",
  // Used when browser location is unavailable. private/fallback-city.json replaces it with the user's own city.
  fallbackCity: { name: "Boston, MA", lat: 42.36, lon: -71.06 },
  fallbackCityFile: "private/fallback-city.json", // { "name": "Town, ST", "lat": 0, "lon": 0 }
} as const;

export const QUOTE = {
  url: "https://www.onestoicquote.com/api/quote", // returns { quote, author, ... }; the author is always shown. Replaced stoic-quotes.com (402 since Dec 13)
  name: "onestoicquote.com",
} as const;

export const HOROSCOPE = {
  feedUrl: "https://astrostyle.com/feed/",
  readMoreUrl: "https://astrostyle.com/horoscopes/daily/virgo/",
  sign: "Virgo",
  credit: "Astrostyle",
  openingSentences: 3, // shown verbatim, credited, with Read more; no fallback source
} as const;
