// Today's open Google Tasks with checkboxes. Checking marks a task done in Google Tasks and takes it off the list; Undo marks it not done.
import type { Section } from "../lib/view-types.ts";
import type { Task } from "../contracts/views.ts";
import { fromDayKey, shortDate } from "../lib/dates.ts";
import { Status } from "./Status.tsx";

type Props = {
  tasks: Section<"tasks">;
  undoable: Task | null; // the task checked off last
  today: string; // "YYYY-MM-DD"; a task due before it is overdue
  error: string | null;
  pending: ReadonlySet<string>; // tasks with a write in flight
  onToggle: (id: string, title: string, done: boolean) => void;
};

export function TasksCard({ tasks, undoable, today, error, pending, onToggle }: Props) {
  const open = tasks.data.filter((t) => !t.completed);
  return (
    <div className="card">
      <div className="card-head"><h2>Today&apos;s tasks</h2><span className="right"><span className="label" style={{ margin: 0 }}>{open.length} open</span></span></div>
      {open.length === 0 && tasks.status.failures.length === 0 && <p className="empty">No open tasks.</p>}
      <ul className="tasks">
        {open.map((t) => (
          <li key={t.id} data-task={t.id}>
            <label>
              <input type="checkbox" checked={false} disabled={pending.has(t.id)} onChange={() => onToggle(t.id, t.title, true)} />
              <span>{t.title}</span>
              {t.due !== null && t.due < today && <small className="overdue">overdue, due {shortDate(fromDayKey(t.due))}</small>}
            </label>
          </li>
        ))}
      </ul>
      {undoable && (
        <p className="status" role="status">
          &ldquo;{undoable.title}&rdquo; is done.{" "}
          <button type="button" className="linkish" disabled={pending.has(undoable.id)} onClick={() => onToggle(undoable.id, undoable.title, false)}>Undo</button>
        </p>
      )}
      {error && <p className="status problem-line" role="alert">{error}</p>}
      <Status status={tasks.status} label="Google Tasks" />
    </div>
  );
}
