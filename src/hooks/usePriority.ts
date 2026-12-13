"use client";
// The morning priority card: edit and save the priority for today.
import { useCallback, useState } from "react";
import type { Section } from "../lib/view-types.ts";
import { postJson } from "./postJson.ts";

export function usePriority(initial: Section<"priority">) {
  const [section, setSection] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  const save = useCallback(async (text: string): Promise<boolean> => {
    setError(null);
    const clean = text.trim();
    const res = await postJson("/api/priority", { forDate: section.data.forDate, text: clean });
    if (!res.ok) {
      setError(`The priority didn't save. ${res.message}`);
      return false;
    }
    setSection((s) => ({ ...s, data: { ...s.data, text: clean, acceptedAt: s.data.acceptedAt ?? new Date().toISOString() } }));
    return true;
  }, [section.data.forDate]);

  return { section, error, save };
}
