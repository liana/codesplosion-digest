// Runs a dossier brief over a meeting's collected facts: the model call, then the quote check (gate 3).
import { BriefOutput, type BriefStatement } from "../../contracts/ai.ts";
import { callAi, type AiClient, type AppTier, type CallResult } from "./gateway.ts";
import { quoteCheck } from "./quote-check.ts";
import { BRIEF_PROMPT_VERSION, BRIEF_SYSTEM, renderBriefInput, sourceAsSent, type BriefInput } from "./prompts/brief.ts";
import type { Db } from "../db.ts";

export type BriefRun = { statements: BriefStatement[]; returned: number };

export function runBrief(db: Db, now: Date, input: BriefInput, opts: { client?: AiClient; tier?: AppTier } = {}): Promise<CallResult<BriefRun>> {
  const sources = new Map(input.sources.map((s) => [s.id as string, sourceAsSent(s.text)])); // the text the model saw
  return callAi({
    db,
    now,
    task: "DOSSIER_BRIEF",
    promptVersion: BRIEF_PROMPT_VERSION,
    system: BRIEF_SYSTEM,
    user: renderBriefInput(input),
    schema: BriefOutput,
    ...opts,
    check: (output) => {
      const { kept } = quoteCheck(output, sources);
      const counts = { returned: output.statements.length, kept: kept.length };
      return kept.length > 0 ? { ok: true, data: { statements: kept, returned: counts.returned }, ...counts } : { ok: false, outcome: "QUOTE_FAIL", ...counts };
    },
  });
}
