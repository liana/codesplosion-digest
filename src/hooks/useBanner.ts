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
  const getCoords = useGeolocation();
  const started = useRef(false);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const coords = await getCoords();
      const q = coords ? `?lat=${coords.lat}&lon=${coords.lon}` : "";
      const res = await fetch(`/api/weather${q}`);
      if (!res.ok) throw new Error(String(res.status));
      const next = (await res.json()) as Banner;
      setBanner((b) => ({ ...next, today: b.today, history: b.history })); // mood saves are the source of truth for mood
    } catch {
      setBanner((b) => ({
        ...b,
        status: { ...b.status, failures: [{ source: "the app", message: "The banner didn't refresh. Refresh to try again." }] },
      }));
    } finally {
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

  return { banner, refreshing, refresh, setMood, moodError };
}
