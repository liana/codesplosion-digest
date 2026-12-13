// The browser names the day a write applies to, but never a day the server hasn't reached.
import { dayKey } from "./dates.ts";

export class FutureDateError extends Error {
  constructor() {
    super("That day hasn't started yet. Reload the page and try again.");
    this.name = "FutureDateError";
  }
}

export function assertNotFuture(date: string, now: Date): void {
  if (date > dayKey(now)) throw new FutureDateError();
}

// A route's answer to a refused date: 400 with the plain message. Null for any other error.
export function futureDateResponse(err: unknown): Response | null {
  return err instanceof FutureDateError ? Response.json({ error: err.message }, { status: 400 }) : null;
}
