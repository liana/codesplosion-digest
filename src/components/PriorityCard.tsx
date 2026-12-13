"use client";
// The priority chosen last night, shown this morning and editable. Nothing is saved until Save.
import { useState } from "react";
import { chosenBeforeDay } from "../lib/priority-label.ts";
import type { Section } from "../lib/view-types.ts";

type Props = { priority: Section<"priority">; error: string | null; onSave: (text: string) => Promise<boolean> };

export function PriorityCard({ priority, error, onSave }: Props) {
  const text = priority.data.text;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);

  const start = () => {
    setDraft(text ?? "");
    setEditing(true);
  };
  const save = async () => {
    setSaving(true);
    if (await onSave(draft)) setEditing(false);
    setSaving(false);
  };

  return (
    <div className="card">
      <p className="label">Top priority{text && chosenBeforeDay(priority.data.acceptedAt, priority.data.forDate) ? " · chosen last night" : ""}</p>
      {editing ? (
        <>
          <textarea className="note-in" rows={2} maxLength={200} value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="Top priority" autoFocus />
          <div className="row">
            <button type="button" className="btn solid" onClick={save} disabled={saving || !draft.trim()}>Save priority</button>
            <button type="button" className="btn quiet" onClick={() => setEditing(false)} disabled={saving}>Cancel</button>
          </div>
        </>
      ) : (
        <>
          <p className="prio">{text ?? "No priority chosen yet."}</p>
          <button type="button" className="linkish" onClick={start}>{text ? "Edit" : "Type one"}</button>
        </>
      )}
      {error && <p className="status problem-line" role="alert">{error}</p>}
    </div>
  );
}
