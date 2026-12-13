import type { TodayView } from "../contracts/views.ts";
import type { ShutdownControls } from "../hooks/useShutdown.ts";
import { TODAY } from "../config/today.ts";
import { clockText, hhmmText, minutesNow, minutesOf } from "../lib/dates.ts";
import { dossierPast, shutdownOpen } from "../lib/workday.ts";
import { Dossier } from "./Dossier.tsx";
import { Shutdown } from "./Shutdown.tsx";

type Props = {
  dossiers: TodayView["dossiers"]["data"];
  shutdown: ShutdownControls;
  now: Date;
  manual: Record<string, boolean>;
  forcedShutdown: boolean;
  onToggle: (id: string, open: boolean | null) => void; // null: back to the clock's choice
  onShutNow: () => void;
  onRollForward: () => void;
};

function NowLine({ now }: { now: Date }) {
  return <div className="now" id="now"><span><b>{clockText(now)}</b></span></div>;
}

// Things with a clock time, in order. The now line sits before the first stop that starts later.
export function Rail({ dossiers, shutdown, now, manual, forcedShutdown, onToggle, onShutNow, onRollForward }: Props) {
  const sorted = [...dossiers].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const nowMin = minutesNow(now);
  const startMin = (iso: string) => minutesNow(new Date(iso));
  const firstNext = sorted.findIndex((d) => !dossierPast(d.endsAt, now));
  const shutMin = minutesOf(TODAY.shutdownAt);
  const nodes: React.ReactNode[] = [];
  let placed = false;
  const placeBefore = (start: number) => {
    if (!placed && start > nowMin) { nodes.push(<NowLine key="now" now={now} />); placed = true; }
  };
  sorted.forEach((d, i) => {
    const past = dossierPast(d.endsAt, now);
    const dur = Math.round((Date.parse(d.endsAt) - Date.parse(d.startsAt)) / 60000);
    placeBefore(startMin(d.startsAt));
    nodes.push(
      <section key={d.calendarEventId} className={`stop${past ? " past" : ""}${i === firstNext ? " next" : ""}`}>
        <div className="time">{clockText(new Date(d.startsAt))}<small>{dur >= 60 && dur % 60 === 0 ? `${dur / 60} hr` : `${dur} min`}</small></div>
        <Dossier dossier={d} open={manual[d.calendarEventId] ?? !past} onToggle={(o) => onToggle(d.calendarEventId, o === !past ? null : o)} />
      </section>,
    );
  });
  placeBefore(shutMin);
  nodes.push(
    <section key="shutdown" className="stop shutdown sd" id="shut">
      <div className="time">{hhmmText(TODAY.shutdownAt)}<small>shutdown</small></div>
      <Shutdown shutdown={shutdown} open={forcedShutdown || shutdownOpen(now)} onShutNow={onShutNow} onRollForward={onRollForward} />
    </section>,
  );
  if (!placed) nodes.push(<NowLine key="now" now={now} />);
  return <div className="rail" id="rail">{nodes}</div>;
}
