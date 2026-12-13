// Slice 5 owns this card: AI spend against the weekly cap, Anthropic today, session sizes and commits.
import type { PulseView } from "../lib/view-types.ts";
import type { SectionStatus } from "../contracts/views.ts";
import { Status } from "./Status.tsx";

export function PulseCard({ pulse }: { pulse: { data: PulseView | null; status: SectionStatus } }) {
  const p = pulse.data;
  const pct = (usd: number) => (p ? Math.min(100, (usd / p.week.capUsd) * 100) : 0);
  return (
    <div className="card">
      <div className="card-head"><h2>Pulse</h2><span className="right"><span className="label" style={{ margin: 0 }}>this week</span></span></div>
      {p ? (
        <>
          <div className="spend" title={p.week.byTier.map((b) => `$${b.usd.toFixed(2)} ${b.tier.toLowerCase()}`).join(", ") + `, of $${p.week.capUsd.toFixed(2)}`}>
            {p.week.byTier.map((b, i) => <i key={b.tier} style={{ width: `${pct(b.usd)}%`, background: i === 0 ? "var(--stem)" : "var(--m5)" }} />)}
          </div>
          <p className="label" style={{ margin: 0 }}>${p.week.spentUsd.toFixed(2)} of ${p.week.capUsd.toFixed(2)} AI budget · resets Monday</p>
          <dl className="kv">
            {p.anthropicToday && (<><dt>Anthropic today</dt><dd>${p.anthropicToday.costUsd.toFixed(2)} · {Math.round(p.anthropicToday.tokens / 1000)}K tokens</dd></>)}
            <dt>Sessions past 150K</dt><dd>{p.sessions.over150k}</dd>
            <dt>Sessions past 200K</dt><dd>{p.sessions.over200k}</dd>
            {p.sessions.largest && (<><dt>Largest session</dt><dd>{p.sessions.largest.project} · {Math.round(p.sessions.largest.tokens / 1000)}K</dd></>)}
            <dt>Commits today</dt><dd>{p.commits.length}</dd>
          </dl>
        </>
      ) : <p className="pending">Pulse arrives with its slice.</p>}
      <Status status={pulse.status} />
    </div>
  );
}
