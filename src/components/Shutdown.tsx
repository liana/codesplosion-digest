"use client";
import { useEffect, useState } from "react";
import type { ShutdownControls } from "../hooks/useShutdown.ts";
import { tasksFailure } from "../lib/shutdown-view.ts";
import { clockText, hhmmText, longDay, weekdayName } from "../lib/dates.ts";
import { TODAY } from "../config/today.ts";

type Props = { shutdown: ShutdownControls; open: boolean; onShutNow: () => void; onRollForward: () => void };

export function Shutdown({ shutdown, open, onShutNow, onRollForward }: Props) {
  const { section, error, saveNote, savePriority, shutDown } = shutdown;
  const data = section.data;
  const next = weekdayName(data.nextBusinessDay);
  const shipped = data.shippedTasks.length;
  const commits = data.shippedCommits.length;
  const t = data.tomorrow;
  const [note, setNote] = useState(data.shippedNote ?? "");
  // What the user typed, or null until they type. Until then the field shows the saved priority, or the draft when it arrives.
  const [typed, setTyped] = useState<string | null>(null);
  const priority = typed ?? t.text ?? t.draft?.text ?? "";
  const needsDraft = open && t.text === null && t.draft === null;
  const { requestDraft } = shutdown;
  useEffect(() => {
    if (needsDraft) void requestDraft();
  }, [needsDraft, requestDraft]);
  const tasksDown = tasksFailure(section.status.failures);
  const shutAt = data.shutdownAt ? clockText(new Date(data.shutdownAt)) : null;
  return (
    <div className="card">
      <div className="card-head">
        <h2>Shutdown</h2>
        {!open && (
          <>
            <span className="meta">
              {shutAt ? `Shut down at ${shutAt} · ` : `Opens at ${hhmmText(TODAY.shutdownAt)} · `}
              {tasksDown ? `${commits} commits shipped · ${tasksDown.message}` : `${shipped} tasks and ${commits} commits shipped · ${data.unfinishedCount} dated unfinished`}
            </span>
            {!shutAt && <span className="right"><button type="button" className="btn" onClick={onShutNow}>Shut down now</button></span>}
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
              <input
                className="note-in"
                placeholder="Add a line about what shipped"
                maxLength={280}
                aria-label="Add a line about what shipped"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                onBlur={() => note.trim() !== (data.shippedNote ?? "") && void saveNote(note)}
              />
            </div>
            <div>
              {!tasksDown && (
                <div className="roll">
                  <h3 className="label">Unfinished</h3>
                  {data.rolledForwardAt ? (
                    <p>Dated tasks moved to <strong>{longDay(data.nextBusinessDay)}</strong> at {clockText(new Date(data.rolledForwardAt))}.</p>
                  ) : (
                    <p>{data.unfinishedCount} dated tasks are still due today or earlier. Roll forward moves them to <strong>{longDay(data.nextBusinessDay)}</strong>.</p>
                  )}
                  {(!data.rolledForwardAt || data.unfinishedCount > 0) && (
                    <button type="button" className="btn" onClick={onRollForward} disabled={data.unfinishedCount === 0}>Move {data.unfinishedCount} dated tasks to {next}</button>
                  )}
                </div>
              )}
              <div className="tomorrow">
                <h3 className="label">Tomorrow&apos;s priority · {t.text ? `saved for ${next}` : `for ${next}`}</h3>
                <textarea className="note-in" maxLength={200} rows={2} value={priority} onChange={(e) => setTyped(e.target.value)} aria-label="Tomorrow's priority" placeholder="What is the one thing for tomorrow?" />
                {!t.text && t.draft && priority === t.draft.text && (
                  <p className="cites">Drafted from: {t.draft.citations.map((c) => `${c.kind} “${c.label}”`).join(" · ")}</p>
                )}
                <div className="row">
                  <button type="button" className="btn solid" onClick={() => void savePriority(priority)} disabled={!priority.trim() || priority.trim() === t.text}>Save priority</button>
                </div>
              </div>
            </div>
          </div>
          {error && <p className="status problem-line" role="alert">{error}</p>}
          {section.status.failures.map((f) => <p className="status problem-line" key={f.source}>{f.message}</p>)}
          <div className="shut-foot">
            <small>{shutAt ? `Shut down at ${shutAt}.` : "Shutdown records the day, then the page rests until morning."}</small>
            <button type="button" className="btn solid" onClick={() => void shutDown()} disabled={shutAt !== null}>{shutAt ? "Shut down" : "Shut down for today"}</button>
          </div>
        </div>
      )}
    </div>
  );
}
