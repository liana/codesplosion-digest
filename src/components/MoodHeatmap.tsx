import { MOOD_HISTORY_WEEKS, MOOD_SCALE } from "../config/mood.ts";
import type { MoodDay } from "../contracts/views.ts";
import { shortDate, fromDayKey } from "../lib/dates.ts";
import { heatmapDays } from "../lib/mood.ts";

const colorOf = (v: number | null) => (v === null ? "transparent" : MOOD_SCALE[v - 1].color);
const wordOf = (v: number | null) => (v === null ? "none" : MOOD_SCALE[v - 1].label);

type Props = { todayKey: string; history: MoodDay[]; selected: string | null; onPick: (date: string) => void };

// 26 weeks on desktop; the older 13 are hidden by CSS on mobile. Each day is split, morning over evening.
export function MoodHeatmap({ todayKey, history, selected, onPick }: Props) {
  const byDate = new Map(history.map((d) => [d.date, d]));
  const days = heatmapDays(todayKey, MOOD_HISTORY_WEEKS.desktop);
  return (
    <div className="heat-wrap">
      <div className="heat" role="group" aria-label="Mood over the last 26 weeks">
        {days.map((d, i) => {
          const m = byDate.get(d.date);
          const label = `${shortDate(fromDayKey(d.date))}, morning ${wordOf(m?.morning ?? null)}, evening ${wordOf(m?.evening ?? null)}`;
          const old = Math.floor(i / 7) < MOOD_HISTORY_WEEKS.desktop - MOOD_HISTORY_WEEKS.mobile;
          return (
            <button
              key={d.date}
              type="button"
              className={`cell${old ? " old" : ""}${selected === d.date ? " sel" : ""}`}
              disabled={d.future}
              aria-label={label}
              aria-pressed={selected === d.date}
              data-date={d.date}
              onClick={() => onPick(d.date)}
            >
              <i style={{ background: colorOf(m?.morning ?? null) }} />
              <i style={{ background: colorOf(m?.evening ?? null) }} />
            </button>
          );
        })}
      </div>
      <div className="heat-key" aria-hidden="true">
        {MOOD_SCALE.map((s) => (
          <span key={s.value}><i style={{ background: s.color }} />{s.label}</span>
        ))}
        <span>Top morning, bottom evening</span>
      </div>
    </div>
  );
}
