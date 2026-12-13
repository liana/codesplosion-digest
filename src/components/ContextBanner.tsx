"use client";
import { useState } from "react";
import { MOOD_SCALE } from "../config/mood.ts";
import { HOROSCOPE } from "../config/context-sources.ts";
import type { MoodDay } from "../contracts/views.ts";
import { dayKey, longDay } from "../lib/dates.ts";
import type { Banner } from "../lib/view-types.ts";
import { greeting, sunPosition } from "../lib/workday.ts";
import { MoodCheckIn } from "./MoodCheckIn.tsx";
import { MoodHeatmap } from "./MoodHeatmap.tsx";

type Props = {
  banner: Banner;
  now: Date;
  expanded: boolean;
  moodError: string | null;
  weatherSettled: boolean; // a refresh has finished, so no weather means it is unavailable
  onToggle: () => void;
  onMood: (date: string, slot: "morning" | "evening", value: number | null) => void;
};

const emojiOf = (v: number | null) => (v === null ? null : MOOD_SCALE[v - 1].emoji);

export function ContextBanner({ banner, now, expanded, moodError, weatherSettled, onToggle, onMood }: Props) {
  const [editing, setEditing] = useState<string | null>(null);
  const todayKey = dayKey(now);
  const sun = sunPosition(now);
  const skyVars = { "--p": sun.progress, "--lift": sun.lift } as React.CSSProperties;
  const { weather, quote, horoscope, today } = banner;

  if (!expanded) {
    return (
      <div className="compact" id="strip" style={skyVars}>
        <span className="g">{greeting(now)}</span>
        {weather && <span className="i"><b>{weather.now}°</b> {weather.condition}</span>}
        <span className="i"><span className="k">Morning</span> {emojiOf(today.morning) ?? "Not yet"}</span>
        <span className="i"><span className="k">Evening</span> {emojiOf(today.evening) ?? "Not yet"}</span>
        {horoscope && <span className="i"><span className="k">♍ Virgo</span> {horoscope.text.slice(0, 60).trim()}…</span>}
        <button type="button" className="exp" onClick={onToggle} aria-expanded="false">Expand ▾</button>
        <div className="sun" />
        <div className="ground" />
      </div>
    );
  }

  const editDay: MoodDay = editing
    ? banner.history.find((d) => d.date === editing) ?? { date: editing, morning: null, evening: null, score: null }
    : today;
  const target = editing ?? todayKey;

  return (
    <section className="banner" id="banner" style={skyVars} aria-label="Today's context">
      <div className="banner-head">
        <h1>{greeting(now)}</h1>
        <span className="label" style={{ margin: 0 }}>{longDay(todayKey)}</span>
        <button type="button" className="collapse" onClick={onToggle} aria-expanded="true">Collapse ▴</button>
      </div>
      <div className="banner-grid">
        <div className="pane">
          {weather ? (
            <div className="wx">
              <b>{weather.now}°</b>
              <span>{weather.condition}</span>
              <span className="range">H {weather.high}° · L {weather.low}°</span>
              <span className="place">{weather.place}</span>
              {weather.usedFallbackCity && <span className="set-city">set city</span>}
            </div>
          ) : (
            <p className="pending">{weatherSettled ? "Weather unavailable" : "Loading weather…"}</p>
          )}
          {quote ? (
            <blockquote className="quote">
              “{quote.text}”
              <cite>{quote.author}</cite>
            </blockquote>
          ) : weatherSettled && <p className="pending">Quote unavailable</p>}
          {horoscope ? (
            <p className="scope">
              <span className="sign">♍ {HOROSCOPE.sign} · today</span>
              {horoscope.text}{" "}
              <a href={horoscope.url} target="_blank" rel="noopener noreferrer">{horoscope.credit} · Read more ↗</a>
            </p>
          ) : weatherSettled && <p className="pending">Horoscope unavailable</p>}
        </div>
        <div className="pane">
          {editing && (
            <div className="editing-bar">
              Editing {longDay(editing)}
              <button type="button" className="linkish" onClick={() => setEditing(null)}>Back to today</button>
            </div>
          )}
          <MoodCheckIn day={editDay} onPick={(slot, value) => onMood(target, slot, value)} />
          {moodError && <p className="problems" role="alert">{moodError}</p>}
          <MoodHeatmap
            todayKey={todayKey}
            history={banner.history}
            selected={editing}
            onPick={(d) => setEditing(d === todayKey ? null : d)}
          />
        </div>
      </div>
      <div className="sun" />
      <div className="ground" />
    </section>
  );
}
