// Loaded into the smoke server with --import. Answers the three context sources from fixtures and refuses every other outside host.
const real = globalThis.fetch;
const now = new Date();

const FEED = `<?xml version="1.0"?><rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><title>Sample</title>
<item><title>Daily horoscopes for today</title><pubDate>${now.toUTCString()}</pubDate>
<content:encoded><![CDATA[<h3>Virgo daily horoscope</h3><p>Invented smoke-test reading, Virgo. A conversation you have been putting off gets easier. Keep the afternoon open.</p><figure>x</figure>]]></content:encoded></item></channel></rss>`;

const json = (body) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  if (url.hostname === "127.0.0.1" || url.hostname === "localhost") return real(input, init);
  if (url.hostname === "api.open-meteo.com") return json({ current: { temperature_2m: 33.6, weather_code: 71 }, daily: { temperature_2m_max: [38.2], temperature_2m_min: [27.4] } });
  if (url.hostname === "stoic-quotes.com") return json({ text: "Invented smoke quote about steady work.", author: "A. Tester" });
  if (url.hostname === "astrostyle.com") return new Response(FEED, { status: 200, headers: { "content-type": "application/rss+xml" } });
  throw new Error(`Smoke run blocks outside host ${url.hostname}`);
};
