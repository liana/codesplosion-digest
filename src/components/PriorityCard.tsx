"use client";
// The priority chosen last night, shown this morning and editable. Nothing is saved until Save.
import { chosenBeforeDay } from "../lib/priority-label.ts";
import type { Section } from "../lib/view-types.ts";
import { EditableText } from "./EditableText.tsx";

type Props = { priority: Section<"priority">; error: string | null; onSave: (text: string) => Promise<boolean> };

export function PriorityCard({ priority, error, onSave }: Props) {
  const text = priority.data.text;
  return (
    <div className="card">
      <p className="label">Top priority{text && chosenBeforeDay(priority.data.acceptedAt, priority.data.forDate) ? " · chosen last night" : ""}</p>
      <EditableText label="Top priority" text={text} empty="No priority chosen yet." startLabel="Type one" saveLabel="Save priority" textClass="prio" maxLength={200} onSave={onSave} />
      {error && <p className="status problem-line" role="alert">{error}</p>}
    </div>
  );
}
