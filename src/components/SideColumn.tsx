import type { Task } from "../contracts/views.ts";
import type { PriorityView, PulseView } from "../lib/view-types.ts";
import type { SectionStatus } from "../contracts/views.ts";
import { ACCOUNT_TITLE, Status } from "./Status.tsx";

type Section<T> = { data: T; status: SectionStatus };

export function SideColumn({ priority, tasks, pulse }: { priority: Section<PriorityView>; tasks: Section<Task[]>; pulse: Section<PulseView | null> }) {
  const done = tasks.data.filter((t) => t.completed).length;
  const p = pulse.data;
  const pct = (usd: number) => (p ? Math.min(100, (usd / p.week.capUsd) * 100) : 0);
  return (
    <aside className="side" aria-label="All day">
      <div className="card">
        <p className="label">Top priority · chosen last night</p>
        <p className="prio">{priority.data.text ?? "No priority chosen yet."}</p>
        <button type="button" className="linkish" disabled title={ACCOUNT_TITLE}>Edit</button>
      </div>
      <div className="card">
        <div className="card-head"><h2>Today&apos;s tasks</h2><span className="right"><span className="label" style={{ margin: 0 }}>{done} of {tasks.data.length} done</span></span></div>
        <ul className="tasks">
          {tasks.data.map((t) => (
            <li key={t.id} className={t.completed ? "done" : undefined}>
              <label><input type="checkbox" checked={t.completed} disabled readOnly title={ACCOUNT_TITLE} /><span>{t.title}</span></label>
            </li>
          ))}
        </ul>
        <Status status={tasks.status} label="Google Tasks" />
      </div>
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
      <span className="fixture sample">Sample data, invented</span>
    </aside>
  );
}
