"use client";
// One saved line of text with the Today page's edit pattern: the text with an Edit link, or Save and Cancel while editing.
// Nothing saves until Save. A failed save keeps the box open; the caller shows the error.
import { useState, type ReactNode } from "react";

type Props = {
  label: string; // names the text box
  text: string | null; // what is saved
  shown?: string | null; // what shows when nothing is saved, such as a draft; editing starts from it
  empty: string; // the line shown when there is nothing to show
  startLabel: string; // the link when there is nothing to show, such as "Type one"
  saveLabel: string;
  textClass: string;
  maxLength: number;
  allowEmpty?: boolean; // saving an empty box clears the text
  children?: ReactNode; // shown under the text when not editing
  onSave: (text: string) => Promise<boolean>;
};

export function EditableText({ label, text, shown, empty, startLabel, saveLabel, textClass, maxLength, allowEmpty = false, children, onSave }: Props) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const visible = text ?? shown ?? null;

  const start = () => {
    setDraft(visible ?? "");
    setEditing(true);
  };
  const save = async () => {
    setSaving(true);
    if (await onSave(draft)) setEditing(false);
    setSaving(false);
  };

  if (editing) {
    return (
      <>
        <textarea className="note-in" rows={2} maxLength={maxLength} value={draft} onChange={(e) => setDraft(e.target.value)} aria-label={label} autoFocus />
        <div className="row">
          <button type="button" className="btn solid" onClick={save} disabled={saving || (!allowEmpty && !draft.trim())}>{saveLabel}</button>
          <button type="button" className="btn quiet" onClick={() => setEditing(false)} disabled={saving}>Cancel</button>
        </div>
      </>
    );
  }
  return (
    <>
      <p className={textClass}>{visible ?? empty}</p>
      {children}
      <button type="button" className="linkish" onClick={start}>{visible ? "Edit" : startLabel}</button>
    </>
  );
}
