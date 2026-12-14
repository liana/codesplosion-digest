// npm run smoke:live: checks against the real accounts. Tasks runs on the "Codesplosion Digest test" list only: this runner
// sets DIGEST_TASK_LIST=test before any module loads. It prints to the terminal only, never a token or personal content.
// The main session runs it; builders and tests do not. Each stream adds its checks in its own module under scripts/smoke-live/.
import { TASK_LISTS } from "../src/config/google.ts";
import type { LiveStatus } from "./smoke-live/report.ts";

process.env[TASK_LISTS.envVar] = "test";

const { tasksLive } = await import("./smoke-live/tasks.ts");
const { dossiersLive } = await import("./smoke-live/dossiers.ts");
const { newslettersLive } = await import("./smoke-live/newsletters.ts");

const results: [string, LiveStatus, string][] = [];
const report = (name: string, status: LiveStatus, detail: string) => {
  results.push([name, status, detail]);
  console.log(`  ${status.padEnd(7)} ${name}: ${detail}`);
};

for (const check of [tasksLive, dossiersLive, newslettersLive]) {
  try {
    await check(report);
  } catch (err) {
    report(check.name, "FAILED", err instanceof Error ? err.name : "unexpected error"); // the name only: a message could carry content
  }
}

const failed = results.some((r) => r[1] === "FAILED");
console.log(failed ? "\nLive smoke FAILED." : "\nLive smoke finished (skipped checks are not passes).");
process.exit(failed ? 1 : 0);
