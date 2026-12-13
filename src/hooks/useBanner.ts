"use client";
// Banner state: refresh on open and on request, and mood check-ins that save through the API.
import { useCallback, useEffect, useRef, useState } from "react";
import type { MoodDay } from "../contracts/views.ts";
import { dayKey } from "../lib/dates.ts";
import { applyMoodDay } from "../lib/mood.ts";
import type { Banner } from "../lib/view-types.ts";
import { useGeolocation } from "./useGeolocation.ts";

export function useBanner(initial: Banner) {
  const [banner, setBanner] = useState(initial);
  const [refreshing, setRefreshing] = useState(false);
  const [moodError, setMoodError] = useState<string | null>(null);
  const [settled, setSettled] = useState(false); // a refresh has finished, so a missing weather means it failed
  const getCoords = useGeolocation();
  const started = useRef(false);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const coords = await getCoords();
      const res = await fetch("/api/refresh", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ scope: "CONTEXT", ...(coords ? { coords } : {}) }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const next = (await res.json()) as Banner;
      // Mood saves are the source of truth for mood, and the last good weather stays when this refresh could not get any.
      setBanner((b) => ({ ...next, weather: next.weather ?? b.weather, today: b.today, history: b.history }));
    } catch {
      setBanner((b) => ({
        ...b,
        status: { ...b.status, failures: [{ source: "the app", message: "Refresh didn't reach the app. Try again." }] },
      }));
    } finally {
      setSettled(true);
      setRefreshing(false);
    }
  }, [getCoords]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void refresh();
  }, [refresh]);

  const setMood = useCallback(async (date: string, slot: "morning" | "evening", value: number | null) => {
    setMoodError(null);
    try {
      const res = await fetch("/api/mood", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ date, slot, value }) });
      if (!res.ok) throw new Error(String(res.status));
      const day = (await res.json()) as MoodDay;
      setBanner((b) => applyMoodDay(b, day, dayKey(new Date())));
    } catch {
      setMoodError("The check-in didn't save. Try again.");
    }
  }, []);

  return { banner, refreshing, settled, refresh, setMood, moodError };
}
