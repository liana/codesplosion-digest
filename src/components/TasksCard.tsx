// Slice 2 owns this card: today's Google Tasks with completion checkboxes.
import type { SectionStatus, Task } from "../contracts/views.ts";
import { ACCOUNT_TITLE, Status } from "./Status.tsx";

export function TasksCard({ tasks }: { tasks: { data: Task[]; status: SectionStatus } }) {
  const done = tasks.data.filter((t) => t.completed).length;
  return (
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
  );
}
