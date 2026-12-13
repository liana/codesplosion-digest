"use client";
// The one clock tick. Starts from the server's time so the first render matches, then follows the browser clock.
import { useEffect, useState } from "react";
import { TODAY } from "../config/today.ts";

export function useClock(serverNow: string): Date {
  const [now, setNow] = useState(() => new Date(serverNow));
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const id = setInterval(tick, TODAY.clockTickMs);
    return () => clearInterval(id);
  }, []);
  return now;
}
