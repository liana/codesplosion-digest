// Slice 2 (wave 1 stub). Today's Google Tasks and the two Tasks writes. Signatures are fixed; slice 2 fills in the bodies.
// The section getter reads live through a TasksClient (src/contracts/tasks-client.ts); tests pass a stub client.
import type { Db } from "../lib/db.ts";
import { dayKey } from "../lib/dates.ts";
import { NotBuilt } from "../lib/not-built.ts";
import { todaySections } from "../../test/fixtures/today.ts";
import type { TasksClient } from "../contracts/tasks-client.ts";
import type { Section } from "../lib/view-types.ts";

// Unfinished tasks due today or earlier, plus tasks completed today. A missing token becomes a section failure.
export async function getTasksSection(_db: Db, now: Date, _client?: TasksClient): Promise<Section<"tasks">> {
  return todaySections(dayKey(now), now.toISOString()).tasks;
}

export async function refreshTasks(_db: Db, _now: Date): Promise<Section<"tasks">> {
  throw new NotBuilt("TASKS refresh");
}

// Write 1 of 2.
export async function completeTask(_client: TasksClient, _taskId: string): Promise<void> {
  throw new NotBuilt("task completion");
}

// Write 2 of 2: every unfinished task due on or before `date` moves to the next business day; records Day.rolledForwardAt.
export async function rollForward(_db: Db, _client: TasksClient, _date: string, _now: Date): Promise<{ moved: number; to: string }> {
  throw new NotBuilt("roll-forward");
}
