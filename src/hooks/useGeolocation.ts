"use client";
// The one owner of browser location. Resolves to coordinates, or to nothing so the route uses the fallback city.
import { useCallback, useRef } from "react";

export type Coords = { lat: number; lon: number };

export function useGeolocation(): () => Promise<Coords | undefined> {
  const cached = useRef<Promise<Coords | undefined> | null>(null);
  return useCallback(() => {
    cached.current ??= new Promise<Coords | undefined>((resolve) => {
      if (typeof navigator === "undefined" || !navigator.geolocation) return resolve(undefined);
      navigator.geolocation.getCurrentPosition(
        (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
        () => resolve(undefined),
        { timeout: 5000, maximumAge: 3_600_000 },
      );
    });
    return cached.current;
  }, []);
}
