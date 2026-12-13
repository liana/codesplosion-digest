// The all-day column. A shell over one card per stream, so slices 2 and 5 never edit the same file.
import type { SectionStatus, Task } from "../contracts/views.ts";
import type { PriorityView, PulseView } from "../lib/view-types.ts";
import { PriorityCard } from "./PriorityCard.tsx";
import { PulseCard } from "./PulseCard.tsx";
import { TasksCard } from "./TasksCard.tsx";

type Section<T> = { data: T; status: SectionStatus };

export function SideColumn({ priority, tasks, pulse }: { priority: Section<PriorityView>; tasks: Section<Task[]>; pulse: Section<PulseView | null> }) {
  return (
    <aside className="side" aria-label="All day">
      <PriorityCard priority={priority} />
      <TasksCard tasks={tasks} />
      <PulseCard pulse={pulse} />
      <span className="fixture sample">Sample data, invented</span>
    </aside>
  );
}
