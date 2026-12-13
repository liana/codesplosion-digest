// What the API routes accept. Each route parses its body with one of these and rejects anything else.
import { z } from "zod";
import { DateKey, MoodSlot, MoodValue, RefreshScope } from "./shared.ts";

// Check in, back-fill or edit any day. A null value clears that check-in.
export const MoodUpsert = z.object({ date: DateKey, slot: MoodSlot, value: MoodValue.nullable() });

// Google Tasks write 1 of 2: mark one task complete.
export const TaskComplete = z.object({ taskId: z.string().min(1) });

// Google Tasks write 2 of 2: move every unfinished task due on `date` to the next business day.
export const RollForward = z.object({ date: DateKey });

export const ShutdownNow = z.object({ date: DateKey });

export const ShippedNote = z.object({ date: DateKey, note: z.string().trim().max(280).nullable() });

// Saves what the user accepted or typed. A draft is never saved on its own.
export const PriorityAccept = z.object({ forDate: DateKey, text: z.string().trim().min(1).max(200) });

// The browser's coordinates for weather. Absent when location is unavailable; the route then uses the fallback city.
export const WeatherQuery = z
  .object({ lat: z.coerce.number().min(-90).max(90), lon: z.coerce.number().min(-180).max(180) })
  .optional();

export const RefreshRequest = z.object({ scope: RefreshScope });
