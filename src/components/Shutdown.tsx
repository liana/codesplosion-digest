"use client";
import { useEffect } from "react";
import type { ShutdownControls } from "../hooks/useShutdown.ts";
import { tasksFailure } from "../lib/shutdown-view.ts";
import { clockText, hhmmText, longDay, weekdayName } from "../lib/dates.ts";
import { TODAY } from "../config/today.ts";
import { EditableText } from "./EditableText.tsx";

type Props = { shutdown: ShutdownControls; open: boolean; onShutNow: () => void; onRollForward: () => void };

export function Shutdown({ shutdown, open, onShutNow, onRollForward }: Props) {
  const { section, error, saveNote, savePriority, shutDown } = shutdown;
  const data = section.data;
  const next = weekdayName(data.nextBusinessDay);
  const shipped = data.shippedTasks.length;
  const commits = data.shippedCommits.length;
  const t = data.tomorrow;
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
              <EditableText label="What shipped" text={data.shippedNote} empty="No line about what shipped yet." startLabel="Add a line" saveLabel="Save note" textClass="note" maxLength={280} allowEmpty onSave={saveNote} />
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
                <h3 className="label">Tomorrow&apos;s priority · {t.text ? `saved for ${next}` : t.draft ? `draft for ${next}, not saved` : `for ${next}`}</h3>
                <EditableText label="Tomorrow's priority" text={t.text} shown={t.draft?.text} empty="No priority chosen yet." startLabel="Type one" saveLabel="Save priority" textClass="prio" maxLength={200} onSave={savePriority}>
                  {!t.text && t.draft && <p className="cites">Drafted from: {t.draft.citations.map((c) => `${c.kind} “${c.label}”`).join(" · ")}</p>}
                </EditableText>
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
