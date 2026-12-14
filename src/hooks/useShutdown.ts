"use client";
// The Shutdown card: the shipped note, roll-forward, tomorrow's priority and the shutdown record.
import { useCallback, useRef, useState } from "react";
import type { Section } from "../lib/view-types.ts";
import { postJson } from "./postJson.ts";
import { runRollForward } from "./rollForwardFlow.ts";

export function useShutdown(initial: Section<"shutdown">) {
  const [section, setSection] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const date = section.data.date;

  const patch = (change: Partial<Section<"shutdown">["data"]>) => setSection((s) => ({ ...s, data: { ...s.data, ...change } }));

  const refresh = useCallback(async () => {
    const res = await postJson<Section<"shutdown">>("/api/refresh", { scope: "SHUTDOWN" });
    if (res.ok) setSection(res.data);
  }, []);

  // Asks once per day for tomorrow's priority draft. A failed draft leaves the field empty to type, so it is not asked for again.
  const asked = useRef<string | null>(null);
  const requestDraft = useCallback(async () => {
    const forDate = section.data.tomorrow.forDate;
    if (asked.current === forDate) return;
    asked.current = forDate;
    await refresh();
  }, [section.data.tomorrow.forDate, refresh]);

  // True once saved, so the edit box can close.
  const saveNote = useCallback(async (note: string): Promise<boolean> => {
    setError(null);
    const clean = note.trim() || null;
    const res = await postJson("/api/shipped-note", { date, note: clean });
    if (res.ok) patch({ shippedNote: clean });
    else setError(`The note didn't save. ${res.message}`);
    return res.ok;
  }, [date]);

  // Success or not, the task list and this card are read again. True once every task has moved.
  const rollForward = useCallback(async (refreshTasks: () => Promise<void>): Promise<boolean> => {
    setError(null);
    const out = await runRollForward(() => postJson("/api/tasks/roll-forward", { date }), () => Promise.all([refreshTasks(), refresh()]).then(() => undefined));
    setError(out.error);
    return out.ok;
  }, [date, refresh]);

  // True once saved, so the edit box can close.
  const savePriority = useCallback(async (text: string): Promise<boolean> => {
    setError(null);
    const clean = text.trim();
    const forDate = section.data.tomorrow.forDate;
    const res = await postJson("/api/priority", { forDate, text: clean });
    if (res.ok) setSection((s) => ({ ...s, data: { ...s.data, tomorrow: { ...s.data.tomorrow, text: clean, acceptedAt: s.data.tomorrow.acceptedAt ?? new Date().toISOString() } } }));
    else setError(`The priority didn't save. ${res.message}`);
    return res.ok;
  }, [section.data.tomorrow.forDate]);

  const shutDown = useCallback(async () => {
    setError(null);
    const res = await postJson<{ shutdownAt?: string }>("/api/shutdown", { date });
    if (!res.ok) setError(`Shutdown didn't save. ${res.message}`);
    else if (res.data.shutdownAt) patch({ shutdownAt: res.data.shutdownAt });
    else await refresh();
  }, [date, refresh]);

  return { section, error, refresh, requestDraft, saveNote, rollForward, savePriority, shutDown };
}
export type ShutdownControls = ReturnType<typeof useShutdown>;
