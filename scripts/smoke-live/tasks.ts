// Slice 2: the real work account's Tasks, on the "Codesplosion Digest test" list only (the runner sets DIGEST_TASK_LIST=test).
// It never creates or deletes tasks and never prints a token or a task title.
import { TASK_LISTS } from "../../src/config/google.ts";
import { dayKey, nextBusinessDay } from "../../src/lib/dates.ts";
import { googleMessage } from "../../src/lib/google/errors.ts";
import { createTasksClient } from "../../src/lib/google/tasks-rest.ts";
import { createTokenProvider } from "../../src/lib/google/token.ts";
import type { Report } from "./report.ts";

export async function tasksLive(report: Report): Promise<void> {
  const client = createTasksClient({ token: createTokenProvider("work"), list: "test" });
  const today = dayKey(new Date());
  const to = nextBusinessDay(today);
  const dueToday = async () => (await client.list({ dueOnOrBefore: today, completedOn: today })).filter((t) => t.completedOn === null && t.due === today);

  try {
    const all = await client.list({ dueOnOrBefore: today, completedOn: today });
    report("read the test list", "passed", `${all.filter((t) => t.completedOn === null).length} open due today or earlier, ${all.filter((t) => t.completedOn !== null).length} done today`);
  } catch (err) {
    // The client refuses to fall back to the default list, so a missing test list skips the write check.
    report("read the test list", "FAILED", `${googleMessage(err, "Google Tasks didn't answer.")} Create a task list named "${TASK_LISTS.test.title}" in Google Tasks if it is missing.`);
    return;
  }

  try {
    const [target] = await dueToday();
    if (!target) {
      report("write check (setDue round trip)", "skipped", `no task due today. Add one by hand: in Google Tasks, open the "${TASK_LISTS.test.title}" list, add any task and set its date to today (${today}).`);
    } else {
      await client.setDue(target.id, to);
      const moved = (await dueToday()).every((t) => t.id !== target.id);
      await client.setDue(target.id, today); // put it back
      const restored = (await dueToday()).some((t) => t.id === target.id);
      if (moved && restored) report("write check (setDue round trip)", "passed", `moved one task to ${to} and back to ${today}`);
      else report("write check (setDue round trip)", "FAILED", `moved: ${moved}, restored: ${restored}. Check the test list by hand.`);
    }
  } catch (err) {
    report("write check (setDue round trip)", "FAILED", googleMessage(err, "Google Tasks refused the write."));
  }
  console.log("  note    completing a task is not exercised live, because it cannot be undone without a third kind of write. The stubbed smoke and unit tests cover it.");
}
