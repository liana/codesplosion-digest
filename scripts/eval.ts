// npm run eval: runs both AI tasks over test/fixtures/eval/ and scores each tier (docs/ai-guidelines.md, Evals).
//   npm run eval                 print the plan (calls and worst-case cost) and stop; makes no API call
//   npm run eval -- --offline    run the whole pipeline against a built-in stub client; makes no API call
//   npm run eval -- --yes        run for real against the Anthropic API. Spends money; start it by hand.
// A real run logs to a throwaway database, so it never counts toward the weekly budget, and stops once it has spent
// --max-usd (default 0.75). Its result is appended to DECISIONS.md.
import { appendFileSync } from "node:fs";
import path from "node:path";
import { tempDb } from "../test/db.ts";
import { dayKey } from "../src/lib/dates.ts";
import { EvalAborted, formatReport, loadFixtures, offlineClient, plan, runEval } from "./eval-lib.ts";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const maxUsd = Number(args[args.indexOf("--max-usd") + 1] ?? "0.75") || 0.75;

const fixtures = loadFixtures();
const p = plan(fixtures);
const usd = (micro: number) => `$${(micro / 1e6).toFixed(2)}`;
console.log(`Eval plan: ${p.briefCalls} brief histories and ${p.priorityCalls} shutdown days.`);
console.log(`  fast tier: ${p.fastCalls} calls, worst case ${usd(p.worstCaseFastMicroUsd)}.`);
console.log(`  if fast misses the bar on both tasks, balanced adds ${p.worstCaseCalls - p.fastCalls} more: up to ${p.worstCaseCalls} calls, worst case ${usd(p.worstCaseTotalMicroUsd)}.`);

if (!flag("offline") && !flag("yes")) {
  console.log("\nNothing was called. Add --yes to run against the Anthropic API (npm run eval -- --yes), or --offline for a dry run.");
  process.exit(0);
}

const offline = flag("offline");
const { db, cleanup } = await tempDb();
try {
  const report = await runEval(db, new Date(), fixtures, { client: offline ? offlineClient() : undefined, capMicroUsd: Math.round(maxUsd * 1e6) });
  const text = formatReport(report, dayKey(new Date()), offline ? "Offline dry run (stub client, not a result)" : "Eval run");
  console.log(`\n${text}`);
  if (!offline) {
    appendFileSync(path.join(import.meta.dirname, "..", "DECISIONS.md"), `\n${text}\n`);
    console.log("\nAppended to DECISIONS.md.");
  }
} catch (err) {
  if (err instanceof EvalAborted) {
    console.error(err.message);
    process.exitCode = 1;
  } else {
    throw err;
  }
} finally {
  await cleanup();
}
