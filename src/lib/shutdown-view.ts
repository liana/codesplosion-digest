// What the Shutdown card shows when Google Tasks failed: the failure line replaces every figure that came from Tasks.
import type { SourceFailure } from "./view-types.ts";
import { TASKS_SOURCE } from "./sources.ts";

export const tasksFailure = (failures: SourceFailure[]): SourceFailure | null => failures.find((f) => f.source === TASKS_SOURCE) ?? null;
