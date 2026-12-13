"use client";
import { useState } from "react";
import type { ShutdownView } from "../lib/view-types.ts";
import { hhmmText, longDay, weekdayName } from "../lib/dates.ts";
import { TODAY } from "../config/today.ts";
import { ACCOUNT_TITLE } from "./Status.tsx";

type Props = { data: ShutdownView; open: boolean; onShutNow: () => void };

export function Shutdown({ data, open, onShutNow }: Props) {
  const [editing, setEditing] = useState(false);
  const next = weekdayName(data.nextBusinessDay);
  const shipped = data.shippedTasks.length;
  const commits = data.shippedCommits.length;
  const t = data.tomorrow;
  return (
    <div className="card">
      <div className="card-head">
        <h2>Shutdown</h2>
        {!open && (
          <>
            <span className="meta">Opens at {hhmmText(TODAY.shutdownAt)} · {shipped} tasks and {commits} commits shipped · {data.unfinishedCount} unfinished</span>
            <span className="right"><button type="button" className="btn" onClick={onShutNow}>Shut down now</button></span>
          </>
        )}
      </div>
      {open && (
        <div className="shut-body">
          <div className="shut-grid">
            <div className="shipped">
              <h3 className="label">What shipped today</h3>
              <ul className="list">
                {data.shippedTasks.map((s) => <li key={s.id}><span className="k">Task</span><span>{s.title}</span></li>)}
                {data.shippedCommits.map((c) => (
                  <li key={c.sha}><span className="k">Commit</span><span>{c.message} <code>{c.repo} · {c.sha}</code></span></li>
                ))}
              </ul>
              <input className="note-in" placeholder="Add a line about what shipped" maxLength={280} aria-label="Add a line about what shipped" disabled title={ACCOUNT_TITLE} />
            </div>
            <div>
              <div className="roll">
                <h3 className="label">Unfinished</h3>
                <p>{data.unfinishedCount} tasks are still due today. Roll forward moves them to <strong>{longDay(data.nextBusinessDay)}</strong>.</p>
                <button type="button" className="btn" disabled title={ACCOUNT_TITLE}>Move {data.unfinishedCount} tasks to {next}</button>
              </div>
              <div className="tomorrow">
                <h3 className="label">Tomorrow&apos;s priority · {t.text ? `saved for ${next}` : "drafted"}</h3>
                {editing ? (
                  <textarea className="note-in" maxLength={200} rows={2} defaultValue={t.text ?? t.draft?.text ?? ""} aria-label="Tomorrow's priority" />
                ) : (
                  <p className="draft">{t.text ?? t.draft?.text ?? "No priority yet."}</p>
                )}
                {!editing && !t.text && t.draft && (
                  <p className="cites">Drafted from: {t.draft.citations.map((c) => `${c.kind} “${c.label}”`).join(" · ")}</p>
                )}
                <div className="row">
                  <button type="button" className="btn solid" disabled title={ACCOUNT_TITLE}>Save priority</button>
                  <button type="button" className="btn quiet" onClick={() => setEditing((e) => !e)}>{editing ? "Cancel" : "Edit"}</button>
                </div>
              </div>
            </div>
          </div>
          <div className="shut-foot">
            <small>Shutdown records the day, then the page rests until morning.</small>
            <button type="button" className="btn solid" disabled title={ACCOUNT_TITLE}>Shut down for today</button>
          </div>
        </div>
      )}
    </div>
  );
}
