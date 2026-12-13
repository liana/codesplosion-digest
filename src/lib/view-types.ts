// Types inferred from the view contracts that views.ts exports only as schemas.
import type { z } from "zod";
import type * as V from "../contracts/views.ts";

export type Weather = z.infer<typeof V.Weather>;
export type Quote = z.infer<typeof V.Quote>;
export type Horoscope = z.infer<typeof V.Horoscope>;
export type Banner = z.infer<typeof V.Banner>;
export type PriorityView = z.infer<typeof V.PriorityView>;
export type PulseView = z.infer<typeof V.PulseView>;
export type ShutdownView = z.infer<typeof V.ShutdownView>;
export type SourceFailure = z.infer<typeof V.SourceFailure>;
export type Commit = z.infer<typeof V.Commit>;
export type NewsPageView = z.infer<typeof V.NewsPage>;
export type NewsLane = z.infer<typeof V.NewsPage>["lane"];
export type Section<K extends "priority" | "dossiers" | "tasks" | "pulse" | "shutdown"> = V.TodayView[K];
