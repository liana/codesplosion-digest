// A TasksClient stub that records every call and keeps task state, so a second roll-forward sees the first one's moves.
import type { RawTask, TasksClient } from "../../src/contracts/tasks-client.ts";

export type Call = { op: "list"; dueOnOrBefore: string; completedOn: string } | { op: "complete"; taskId: string } | { op: "reopen"; taskId: string } | { op: "setDue"; taskId: string; due: string };

export class StubClient implements TasksClient {
  calls: Call[] = [];
  tasks: RawTask[];
  // Returned on every list regardless of the query, to prove the service does not trust the client to filter.
  stray: RawTask[];
  constructor(tasks: RawTask[], stray: RawTask[] = []) {
    this.tasks = tasks.map((t) => ({ ...t }));
    this.stray = stray;
  }
  async list(query: { dueOnOrBefore: string; completedOn: string }): Promise<RawTask[]> {
    this.calls.push({ op: "list", ...query });
    const hits = this.tasks.filter((t) => (t.completedOn === null ? t.due !== null && t.due <= query.dueOnOrBefore : t.completedOn === query.completedOn));
    return [...hits, ...this.stray].map((t) => ({ ...t }));
  }
  async complete(taskId: string): Promise<void> {
    this.calls.push({ op: "complete", taskId });
  }
  async reopen(taskId: string): Promise<void> {
    this.calls.push({ op: "reopen", taskId });
  }
  async setDue(taskId: string, due: string): Promise<void> {
    this.calls.push({ op: "setDue", taskId, due });
    const t = this.tasks.find((x) => x.id === taskId);
    if (t) t.due = due;
  }
  writes() {
    return this.calls.filter((c) => c.op !== "list");
  }
}

export const open = (id: string, due: string | null): RawTask => ({ id, title: `Task ${id}`, due, completedOn: null });
export const done = (id: string, due: string | null, completedOn: string): RawTask => ({ id, title: `Task ${id}`, due, completedOn });

// 2026-12-11 is a Friday; the 12th a Saturday, the 13th a Sunday, the 14th a Monday.
export const at = (key: string, h = 10, m = 0) => {
  const [y, mo, d] = key.split("-").map(Number);
  return new Date(y, mo - 1, d, h, m, 0, 0);
};
