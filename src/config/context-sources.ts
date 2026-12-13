// Sources for the context banner. Each is called at most once per refresh.
export const WEATHER = {
  url: "https://api.open-meteo.com/v1/forecast",
  unit: "F",
  fallbackCity: { name: "Boston", lat: 42.36, lon: -71.06 }, // used when browser location is unavailable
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
