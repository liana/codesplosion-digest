// Today's Google Tasks with completion checkboxes. A checked task stays checked; completing is the only write the card makes.
import type { Section } from "../lib/view-types.ts";
import { fromDayKey, shortDate } from "../lib/dates.ts";
import { Status } from "./Status.tsx";

type Props = {
  tasks: Section<"tasks">;
  today: string; // "YYYY-MM-DD"; a task due before it is overdue
  error: string | null;
  onComplete: (id: string, title: string) => void;
};

export function TasksCard({ tasks, today, error, onComplete }: Props) {
  const done = tasks.data.filter((t) => t.completed).length;
  return (
    <div className="card">
      <div className="card-head"><h2>Today&apos;s tasks</h2><span className="right"><span className="label" style={{ margin: 0 }}>{done} of {tasks.data.length} done</span></span></div>
      {tasks.data.length === 0 && tasks.status.failures.length === 0 && <p className="empty">Nothing due today.</p>}
      <ul className="tasks">
        {tasks.data.map((t) => (
          <li key={t.id} className={t.completed ? "done" : undefined} data-task={t.id}>
            <label>
              <input type="checkbox" checked={t.completed} disabled={t.completed} onChange={() => onComplete(t.id, t.title)} />
              <span>{t.title}</span>
              {!t.completed && t.due !== null && t.due < today && <small className="overdue">overdue, due {shortDate(fromDayKey(t.due))}</small>}
            </label>
          </li>
        ))}
      </ul>
      {error && <p className="status problem-line" role="alert">{error}</p>}
      <Status status={tasks.status} label="Google Tasks" />
    </div>
  );
}
