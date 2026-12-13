// The top priority: the one chosen last night, shown this morning, and tomorrow's, saved at shutdown.
// Saved only in the local Priority row, never to Google Tasks or Notion. The AI draft arrives in 3b, so draft stays null.
import type { Db } from "../lib/db.ts";
import { dayKey } from "../lib/dates.ts";
import type { PriorityView, Section } from "../lib/view-types.ts";

// The priority for `forDate`: text and acceptedAt once the user saved it, otherwise empty.
export async function getPriorityView(db: Db, forDate: string): Promise<PriorityView> {
  const row = await db.priority.findUnique({ where: { forDate } });
  return { forDate, text: row?.text ?? null, acceptedAt: row?.acceptedAt?.toISOString() ?? null, draft: null };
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
