// The all-day column. A shell over one card per stream, so slices 2 and 5 never edit the same file.
import type { PulseView } from "../lib/view-types.ts";
import type { SectionStatus } from "../contracts/views.ts";
import type { usePriority } from "../hooks/usePriority.ts";
import type { useTasks } from "../hooks/useTasks.ts";
import { PriorityCard } from "./PriorityCard.tsx";
import { PulseCard } from "./PulseCard.tsx";
import { TasksCard } from "./TasksCard.tsx";

type Section<T> = { data: T; status: SectionStatus };

type Props = {
  date: string;
  priority: ReturnType<typeof usePriority>;
  tasks: ReturnType<typeof useTasks>;
  onToggleTask: (id: string, title: string, done: boolean) => void;
  pulse: Section<PulseView | null>;
};

export function SideColumn({ date, priority, tasks, onToggleTask, pulse }: Props) {
  return (
    <aside className="side" aria-label="All day">
      <PriorityCard priority={priority.section} error={priority.error} onSave={priority.save} />
      <TasksCard tasks={tasks.section} today={date} error={tasks.error} pending={tasks.pending} onToggle={onToggleTask} />
      <PulseCard pulse={pulse} />
      <span className="fixture sample">Sample data, invented</span>
    </aside>
  );
}
