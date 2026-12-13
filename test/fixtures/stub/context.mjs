// Slice 1: the three context-banner sources.
const now = new Date();
const FEED = `<?xml version="1.0"?><rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><title>Sample</title>
<item><title>Daily horoscopes for today</title><pubDate>${now.toUTCString()}</pubDate>
<content:encoded><![CDATA[<h3>Virgo daily horoscope</h3><p>Invented smoke-test reading, Virgo. A conversation you have been putting off gets easier. Keep the afternoon open.</p><figure>x</figure>]]></content:encoded></item></channel></rss>`;

const json = (body) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

export const hosts = {
  "api.open-meteo.com": () => json({ current: { temperature_2m: 33.6, weather_code: 71 }, daily: { temperature_2m_max: [38.2], temperature_2m_min: [27.4] } }),
  "www.onestoicquote.com": () => json({ quote: "Invented smoke quote about steady work.", author: "A. Tester", id: "q0", tradition: "stoic" }),
  "astrostyle.com": () => new Response(FEED, { status: 200, headers: { "content-type": "application/rss+xml" } }),
};
