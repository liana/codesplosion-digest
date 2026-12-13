"use client";
// Today's tasks: the checkbox completes a task in Google Tasks, shown done at once and rolled back with a plain message if the write fails.
import { useCallback, useState } from "react";
import type { Section } from "../lib/view-types.ts";
import { postJson } from "./postJson.ts";

type TasksSection = Section<"tasks">;

export function useTasks(initial: TasksSection) {
  const [section, setSection] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  const setDone = (id: string, completed: boolean) =>
    setSection((s) => ({ ...s, data: s.data.map((t) => (t.id === id ? { ...t, completed } : t)) }));

  // True once Google has the task complete.
  const complete = useCallback(async (id: string, title: string): Promise<boolean> => {
    setError(null);
    setDone(id, true);
    const res = await postJson("/api/tasks/complete", { taskId: id });
    if (!res.ok) {
      setDone(id, false);
      setError(`"${title}" wasn't marked done. ${res.message}`);
    }
    return res.ok;
  }, []);

  const refresh = useCallback(async () => {
    const res = await postJson<TasksSection>("/api/refresh", { scope: "TASKS" });
    if (res.ok) setSection(res.data);
  }, []);

  return { section, error, complete, refresh };
}
