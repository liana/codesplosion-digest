"use client";
// Today's tasks: the checkbox checks a task off or unchecks it in Google Tasks, shown at once and rolled back with a plain message if the write fails.
import { useCallback, useRef, useState } from "react";
import type { Section } from "../lib/view-types.ts";
import { postJson } from "./postJson.ts";

type TasksSection = Section<"tasks">;

export function useTasks(initial: TasksSection) {
  const [section, setSection] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  // Tasks with a write in flight. Their checkboxes stay disabled until it settles, so two writes for one task never race.
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  // The task checked off last, so the card can offer Undo once it has left the list.
  const [lastDone, setLastDone] = useState<string | null>(null);
  const inFlight = useRef(new Set<string>());

  const setDone = (id: string, completed: boolean) =>
    setSection((s) => ({ ...s, data: s.data.map((t) => (t.id === id ? { ...t, completed } : t)) }));

  // True once Google has the task in the new state.
  const toggle = useCallback(async (id: string, title: string, done: boolean): Promise<boolean> => {
    if (inFlight.current.has(id)) return false;
    inFlight.current.add(id);
    setPending(new Set(inFlight.current));
    setError(null);
    setDone(id, done);
    setLastDone(done ? id : null);
    const res = await postJson("/api/tasks/complete", { taskId: id, done });
    if (!res.ok) {
      setDone(id, !done);
      setError(`"${title}" wasn't marked ${done ? "done" : "not done"}. ${res.message}`);
    }
    inFlight.current.delete(id);
    setPending(new Set(inFlight.current));
    return res.ok;
  }, []);

  const refresh = useCallback(async () => {
    const res = await postJson<TasksSection>("/api/refresh", { scope: "TASKS" });
    if (res.ok) setSection(res.data);
  }, []);

  const undoable = section.data.find((t) => t.id === lastDone && t.completed) ?? null;
  return { section, undoable, error, pending, toggle, refresh };
}
