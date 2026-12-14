// An in-memory TasksClient for tests: the same list rules as the REST client (open tasks that are undated or due on or before the day), and a log of every call.
import type { RawTask, TasksClient } from "../src/contracts/tasks-client.ts";

export function fakeTasksClient(initial: RawTask[]) {
  const tasks = initial.map((t) => ({ ...t }));
  const calls: string[] = [];
  const client: TasksClient = {
    async list({ dueOnOrBefore, completedOn }) {
      calls.push("list");
      return tasks
        .filter((t) => (t.completedOn === null ? t.due === null || t.due <= dueOnOrBefore : t.completedOn === completedOn))
        .map((t) => ({ ...t }));
    },
    async complete(id) {
      calls.push(`complete:${id}`);
    },
    async reopen(id) {
      calls.push(`reopen:${id}`);
    },
    async setDue(id, due) {
      calls.push(`setDue:${id}:${due}`);
      const t = tasks.find((x) => x.id === id);
      if (t) t.due = due;
    },
  };
  return { client, calls, tasks };
}

export const task = (id: string, due: string | null, completedOn: string | null = null): RawTask => ({ id, title: `Task ${id}`, due, completedOn });
