// npm run smoke:live: the slice 2 check against the real work account, on the "Codesplosion Digest test" task list only.
// It sets DIGEST_TASK_LIST=test itself and refuses to run without that list. It never creates or deletes tasks, never prints a
// token or a task title, and prints to the terminal only. The main session runs it; builders and tests do not.
import { TASK_LISTS } from "../src/config/google.ts";

process.env[TASK_LISTS.envVar] = "test";

const { createTasksClient } = await import("../src/lib/google/tasks-rest.ts");
const { createTokenProvider } = await import("../src/lib/google/token.ts");
const { googleMessage } = await import("../src/lib/google/errors.ts");
const { dayKey, nextBusinessDay } = await import("../src/lib/dates.ts");

const results: [string, "passed" | "skipped" | "FAILED", string][] = [];
const report = (name: string, status: "passed" | "skipped" | "FAILED", detail: string) => {
  results.push([name, status, detail]);
  console.log(`  ${status.padEnd(7)} ${name}: ${detail}`);
};

const client = createTasksClient({ token: createTokenProvider("work"), list: "test" });
const today = dayKey(new Date());
const to = nextBusinessDay(today);
const dueToday = async () => (await client.list({ dueOnOrBefore: today, completedOn: today })).filter((t) => t.completedOn === null && t.due === today);

try {
  const all = await client.list({ dueOnOrBefore: today, completedOn: today });
  report("read the test list", "passed", `${all.filter((t) => t.completedOn === null).length} open due today or earlier, ${all.filter((t) => t.completedOn !== null).length} done today`);
} catch (err) {
  // The client refuses to fall back to the default list, so a missing test list stops the run here.
  report("read the test list", "FAILED", googleMessage(err, "Google Tasks didn't answer."));
  console.log(`\nStopped. Create a task list named "${TASK_LISTS.test.title}" in Google Tasks, then run npm run smoke:live again.`);
  process.exit(1);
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

const failed = results.some((r) => r[1] === "FAILED");
console.log(failed ? "\nLive smoke FAILED." : "\nLive smoke finished (skipped checks are not passes).");
process.exit(failed ? 1 : 0);
