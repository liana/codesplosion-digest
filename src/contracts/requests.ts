// What the API routes accept. Each route parses its body with one of these and rejects anything else.
import { z } from "zod";
import { DateKey, MoodSlot, MoodValue, RefreshScope } from "./shared.ts";

// Check in, back-fill or edit any day. A null value clears that check-in.
export const MoodUpsert = z.object({ date: DateKey, slot: MoodSlot, value: MoodValue.nullable() });

// Google Tasks writes 1 and 2 of 3: check one task off, or uncheck it (done: false).
// Google Tasks IDs are URL-safe base64. Anything else ("..", ".", slashes) is refused before it reaches a URL.
export const TaskId = z.string().regex(/^[A-Za-z0-9_-]{1,256}$/);
export const TaskComplete = z.object({ taskId: TaskId, done: z.boolean().default(true) });

// Google Tasks write 3 of 3: move every unfinished task due on or before `date` to the next business day,
// so a day without a shutdown never strands its tasks (decided Dec 13).
export const RollForward = z.object({ date: DateKey });

export const ShutdownNow = z.object({ date: DateKey });

export const ShippedNote = z.object({ date: DateKey, note: z.string().trim().max(280).nullable() });

// Saves what the user accepted or typed. A draft is never saved on its own.
export const PriorityAccept = z.object({ forDate: DateKey, text: z.string().trim().min(1).max(200) });

// The browser's coordinates for weather. Both or neither: absent means location is unavailable,
// and the refresh uses the fallback city. Numbers only, so a missing value is rejected, never read as 0.
export const Coordinates = z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) });

// Every refresh is a POST (state-changing: it writes a RefreshRun and fetches sources).
export const RefreshRequest = z.object({ scope: RefreshScope, coords: Coordinates.optional() });
