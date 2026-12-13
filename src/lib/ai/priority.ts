// Runs a tomorrow's-priority draft over open tasks, tomorrow's meetings and what shipped: the model call, then the ID check (gate 4).
import { PriorityOutput } from "../../contracts/ai.ts";
import { callAi, type AiClient, type AppTier, type CallResult } from "./gateway.ts";
import { idCheck } from "./id-check.ts";
import { PRIORITY_PROMPT_VERSION, PRIORITY_SYSTEM, renderPriorityInput, type PriorityInput } from "./prompts/priority.ts";
import type { Db } from "../db.ts";

export function runPriority(db: Db, now: Date, input: PriorityInput, opts: { client?: AiClient; tier?: AppTier } = {}): Promise<CallResult<PriorityOutput>> {
  const known = { taskIds: new Set(input.tasks.map((t) => t.id)), meetingIds: new Set(input.meetings.map((m) => m.id)) };
  return callAi({
    db,
    now,
    task: "TOMORROW_PRIORITY",
    promptVersion: PRIORITY_PROMPT_VERSION,
    system: PRIORITY_SYSTEM,
    user: renderPriorityInput(input),
    schema: PriorityOutput,
    ...opts,
    check: (output) => {
      const { valid } = idCheck(output, known);
      return valid.length > 0 ? { ok: true, data: { ...output, citations: valid } } : { ok: false, outcome: "ID_FAIL" };
    },
  });
}
