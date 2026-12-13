"use client";
// A newsletter page: refresh on open when nothing has refreshed today, and on request.
import { useCallback, useEffect, useState } from "react";
import { dayKey } from "../lib/dates.ts";
import type { NewsPageView } from "../lib/view-types.ts";

export function useNewsPage(initial: NewsPageView) {
  const [page, setPage] = useState(initial);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/refresh", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ scope: initial.status.scope }),
      });
      if (!res.ok) throw new Error(String(res.status));
      setPage((await res.json()) as NewsPageView);
    } catch {
      setPage((p) => ({ ...p, status: { ...p.status, failures: [{ source: "the app", message: "Refresh didn't reach the app. Try again." }] } }));
    } finally {
      setRefreshing(false);
    }
  }, [initial.status.scope]);

  // One refresh per open, on a timer so the effect sets no state itself. A StrictMode remount clears the first timer.
  useEffect(() => {
    const last = initial.status.refreshedAt;
    if (last && dayKey(new Date(last)) === dayKey(new Date())) return;
    const id = setTimeout(() => void refresh(), 0);
    return () => clearTimeout(id);
  }, [initial.status.refreshedAt, refresh]);

  return { page, refreshing, refresh };
}
