// The Pulse card: AI spend against the weekly cap, Anthropic today, session sizes, tokens by project and day, commits.
import { Fragment } from "react";
import type { PulseView } from "../lib/view-types.ts";
import type { SectionStatus } from "../contracts/views.ts";
import { hiddenRows } from "../lib/pulse-sources.ts";
import { shortDate } from "../lib/dates.ts";
import { Status } from "./Status.tsx";

const k = (n: number) => `${Math.round(n / 1000)}K`;
const COMMITS_SHOWN = 5;
const DAYS_SHOWN = 6;

export function PulseCard({ pulse }: { pulse: { data: PulseView | null; status: SectionStatus } }) {
  const p = pulse.data;
  const { sessions: logsDown, commits: githubDown } = hiddenRows(pulse.status.failures);
  const pct = (usd: number) => (p ? Math.min(100, (usd / p.week.capUsd) * 100) : 0);
  return (
    <div className="card" id="pulse">
      <div className="card-head"><h2>Pulse</h2><span className="right"><span className="label" style={{ margin: 0 }}>this week</span></span></div>
      {p ? (
        <>
          <div className="spend" title={p.week.byTier.map((b) => `$${b.usd.toFixed(2)} ${b.tier.toLowerCase()}`).join(", ") + `, of $${p.week.capUsd.toFixed(2)}`}>
            {p.week.byTier.map((b, i) => <i key={b.tier} style={{ width: `${pct(b.usd)}%`, background: i === 0 ? "var(--stem)" : "var(--m5)" }} />)}
          </div>
          <p className="label" style={{ margin: 0 }}>${p.week.spentUsd.toFixed(2)} of ${p.week.capUsd.toFixed(2)} AI budget · resets Monday</p>
          <dl className="kv">
            {p.week.byTier.map((b) => (
              <Fragment key={b.tier}><dt>{b.tier === "FAST" ? "Fast tier" : "Balanced tier"}</dt><dd>${b.usd.toFixed(2)} · {b.calls} calls</dd></Fragment>
            ))}
            {p.anthropicToday && (<><dt>Anthropic today</dt><dd>${p.anthropicToday.costUsd.toFixed(2)} · {k(p.anthropicToday.tokens)} tokens</dd></>)}
            {!logsDown && (<><dt>Sessions past 150K</dt><dd>{p.sessions.over150k}</dd><dt>Sessions past 200K</dt><dd>{p.sessions.over200k}</dd></>)}
            {!logsDown && p.sessions.largest && (<><dt>Largest session</dt><dd>{p.sessions.largest.project} · {k(p.sessions.largest.tokens)}</dd></>)}
            {!githubDown && (<><dt>Commits today</dt><dd>{p.commits.length}</dd></>)}
          </dl>
          {!logsDown && p.sessions.byProjectDay.length > 0 && (
            <>
              <p className="label pulse-sub">Tokens by project and day</p>
              <ul className="pulse-list" data-testid="pulse-days">
                {p.sessions.byProjectDay.slice(0, DAYS_SHOWN).map((r) => (
                  <li key={`${r.project}-${r.date}`}><span>{r.project} · {shortDate(`${r.date}T12:00:00`)}</span><span>{k(r.tokens)}</span></li>
                ))}
              </ul>
            </>
          )}
          {!githubDown && p.commits.length > 0 && (
            <>
              <p className="label pulse-sub">Commits today</p>
              <ul className="pulse-list" data-testid="pulse-commits">
                {p.commits.slice(0, COMMITS_SHOWN).map((c) => (
                  <li key={`${c.repo}-${c.sha}`}><a href={c.url} target="_blank" rel="noreferrer">{c.message}</a><span>{c.repo}</span></li>
                ))}
              </ul>
            </>
          )}
        </>
      ) : <p className="pending">Pulse didn&apos;t load. Refresh to try again.</p>}
      <Status status={pulse.status} />
    </div>
  );
}
