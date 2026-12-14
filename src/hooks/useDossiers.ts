"use client";
// Today's dossiers. The page loads them with facts and any stored brief; when a brief is still pending, one refresh asks the
// server to write it and the answer replaces the section.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Section } from "../lib/view-types.ts";
import { postJson } from "./postJson.ts";

// True while any meeting has no recorded brief outcome. A meeting whose refresh recorded ready, empty, failed or budget is never asked again on open.
export const briefsWaiting = (dossiers: Section<"dossiers">["data"]): boolean => dossiers.some((d) => d.brief.state === "pending");

export function useDossiers(initial: Section<"dossiers">) {
  const [section, setSection] = useState(initial);
  const asked = useRef(false);

  const refresh = useCallback(async () => {
    const res = await postJson<Section<"dossiers">>("/api/refresh", { scope: "DOSSIERS" });
    if (res.ok) {
      setSection(res.data);
      return;
    }
    // The server didn't answer: a brief that was waiting can't arrive, so say so instead of waiting forever.
    setSection((s) => ({
      data: s.data.map((d) => (d.brief.state === "pending" ? { ...d, brief: { state: "failed" as const, message: "Couldn't write the brief." as const } } : d)),
      status: { ...s.status, refreshedAt: null, failures: [...s.status.failures.filter((f) => f.source !== "Dossiers"), { source: "Dossiers", message: res.message }] },
    }));
  }, []);

  const waiting = briefsWaiting(section.data);
  useEffect(() => {
    if (waiting && !asked.current) {
      asked.current = true;
      void refresh();
    }
  }, [waiting, refresh]);

  return { section, refresh };
}
export type DossierControls = ReturnType<typeof useDossiers>;
