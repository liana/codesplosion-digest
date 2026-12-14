// The top priority: the one chosen last night, shown this morning, and tomorrow's, saved at shutdown.
// Saved only in the local Priority row, never to Google Tasks or Notion. Tomorrow's draft comes from the AI gateway and
// is only a draft: nothing is saved as the priority until the user accepts or types one.
import type { PriorityOutput } from "../contracts/ai.ts";
import { CitationView } from "../contracts/views.ts";
import type { Db } from "../lib/db.ts";
import { dayKey } from "../lib/dates.ts";
import { hashInput, type AiClient } from "../lib/ai/gateway.ts";
import { runPriority } from "../lib/ai/priority.ts";
import { PRIORITY_PROMPT_VERSION, PRIORITY_SYSTEM, renderPriorityInput, type PriorityInput } from "../lib/ai/prompts/priority.ts";
import type { PriorityView, Section } from "../lib/view-types.ts";

// The priority for `forDate`: text and acceptedAt once the user saved it, and the stored AI draft with its labeled citations.
export async function getPriorityView(db: Db, forDate: string): Promise<PriorityView> {
  const row = await db.priority.findUnique({ where: { forDate } });
  const citations = row?.draftText ? CitationView.array().min(1).safeParse(row.draftCitations) : null;
  return {
    forDate,
    text: row?.text ?? null,
    acceptedAt: row?.acceptedAt?.toISOString() ?? null,
    draft: row?.draftText && citations?.success ? { text: row.draftText, citations: citations.data } : null,
  };
}

export async function getPrioritySection(db: Db, now: Date): Promise<Section<"priority">> {
  return {
    data: await getPriorityView(db, dayKey(now)),
    status: { scope: "TODAY", refreshedAt: now.toISOString(), failures: [] },
  };
}

// Saves what the user accepted or typed for `forDate` and sets acceptedAt. Editing a saved priority keeps its first acceptedAt,
// so the "accepted before the day began" measure stays true to when it was first chosen.
export async function acceptPriority(db: Db, forDate: string, text: string, now: Date): Promise<void> {
  const clean = text.trim();
  if (!clean) throw new Error("A priority needs some text.");
  const existing = await db.priority.findUnique({ where: { forDate } });
  await db.priority.upsert({
    where: { forDate },
    create: { forDate, text: clean, acceptedAt: now },
    update: { text: clean, acceptedAt: existing?.acceptedAt ?? now },
  });
}

// Outcomes that would only repeat on the same input. A budget refusal or an API error may succeed on a later refresh.
const PERMANENT_FAILURES = ["SCHEMA_FAIL", "REFUSAL", "MAX_TOKENS", "ID_FAIL"] as const;

// Drafts at most once per day: calls that overlap share one run, and a day that already has a draft or a saved priority is left alone.
const drafting = new WeakMap<Db, Map<string, Promise<void>>>();

// Drafts the priority for `forDate` from the input and stores it with each citation labeled by its task or meeting title.
// Does nothing when the day already has a text or a draft, when the same input already failed for good, or when the call fails;
// the field then stays empty to type.
export function draftPriority(db: Db, now: Date, forDate: string, input: PriorityInput, client?: AiClient): Promise<void> {
  const byDay = drafting.get(db) ?? new Map<string, Promise<void>>();
  drafting.set(db, byDay);
  const running = byDay.get(forDate);
  if (running) return running;
  const run = (async () => {
    const existing = await db.priority.findUnique({ where: { forDate } });
    if (existing?.text || existing?.draftText) return;
    const inputHash = hashInput("TOMORROW_PRIORITY", PRIORITY_PROMPT_VERSION, PRIORITY_SYSTEM, renderPriorityInput(input));
    if (await db.aiCall.findFirst({ where: { inputHash, outcome: { in: [...PERMANENT_FAILURES] } }, select: { id: true } })) return;
    const result = await runPriority(db, now, input, { client });
    if (!result.ok) return;
    const labelOf = (c: PriorityOutput["citations"][number]) =>
      (c.kind === "task" ? input.tasks : input.meetings).find((x) => x.id === c.id)?.title ?? c.id;
    const citations = result.data.citations.map((c) => ({ ...c, label: labelOf(c) }));
    const draft = { draftText: result.data.text, draftCitations: citations, draftAiCallId: result.aiCallId };
    await db.priority.upsert({ where: { forDate }, create: { forDate, ...draft }, update: draft });
  })().finally(() => {
    byDay.delete(forDate);
  });
  byDay.set(forDate, run);
  return run;
}
