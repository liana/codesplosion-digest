"use client";
// The Shutdown card: the shipped note, roll-forward, tomorrow's priority and the shutdown record.
import { useCallback, useState } from "react";
import type { Section } from "../lib/view-types.ts";
import { postJson } from "./postJson.ts";

export function useShutdown(initial: Section<"shutdown">) {
  const [section, setSection] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const date = section.data.date;

  const patch = (change: Partial<Section<"shutdown">["data"]>) => setSection((s) => ({ ...s, data: { ...s.data, ...change } }));

  const refresh = useCallback(async () => {
    const res = await postJson<Section<"shutdown">>("/api/refresh", { scope: "SHUTDOWN" });
    if (res.ok) setSection(res.data);
  }, []);

  const saveNote = useCallback(async (note: string) => {
    setError(null);
    const clean = note.trim() || null;
    const res = await postJson("/api/shipped-note", { date, note: clean });
    if (res.ok) patch({ shippedNote: clean });
    else setError(`The note didn't save. ${res.message}`);
  }, [date]);

  // True once the tasks have moved.
  const rollForward = useCallback(async (): Promise<boolean> => {
    setError(null);
    const res = await postJson("/api/tasks/roll-forward", { date });
    if (!res.ok) {
      setError(`The tasks didn't move. ${res.message}`);
      return false;
    }
    await refresh();
    return true;
  }, [date, refresh]);

  const savePriority = useCallback(async (text: string) => {
    setError(null);
    const clean = text.trim();
    const forDate = section.data.tomorrow.forDate;
    const res = await postJson("/api/priority", { forDate, text: clean });
    if (res.ok) setSection((s) => ({ ...s, data: { ...s.data, tomorrow: { ...s.data.tomorrow, text: clean, acceptedAt: s.data.tomorrow.acceptedAt ?? new Date().toISOString() } } }));
    else setError(`The priority didn't save. ${res.message}`);
  }, [section.data.tomorrow.forDate]);

  const shutDown = useCallback(async () => {
    setError(null);
    const res = await postJson("/api/shutdown", { date });
    if (res.ok) patch({ shutdownAt: new Date().toISOString() });
    else setError(`Shutdown didn't save. ${res.message}`);
  }, [date]);

  return { section, error, refresh, saveNote, rollForward, savePriority, shutDown };
}
export type ShutdownControls = ReturnType<typeof useShutdown>;
