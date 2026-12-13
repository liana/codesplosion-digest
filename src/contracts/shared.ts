// Primitives shared by views and requests.
import { z } from "zod";

// A local calendar day, the same string the database stores.
export const DateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export type DateKey = z.infer<typeof DateKey>;

// An instant, serialized as ISO 8601 with an offset.
export const Instant = z.iso.datetime({ offset: true });

// Scream, Awful, Rough, Okay, Good, Amazing.
export const MoodValue = z.number().int().min(1).max(6);
export type MoodValue = z.infer<typeof MoodValue>;

export const MoodSlot = z.enum(["morning", "evening"]);

// Mirrors enum RefreshScope in prisma/schema.prisma.
export const RefreshScope = z.enum([
  "TODAY",
  "CONTEXT",
  "DOSSIERS",
  "TASKS",
  "PULSE",
  "SHUTDOWN",
  "NEWS_AI",
  "NEWS_HEALTHCARE",
  "NEWS_HOME_DESIGN",
]);
export type RefreshScope = z.infer<typeof RefreshScope>;

export const NewsLane = z.enum(["AI", "HEALTHCARE", "HOME_DESIGN"]);
export const NewsAccess = z.enum(["FEED", "INBOX"]);
export const AiTier = z.enum(["FAST", "BALANCED"]);
