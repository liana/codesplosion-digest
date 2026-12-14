// Slice 3b (wave 2 stub). The CalendarClient over the Google Calendar REST API: one read, the primary calendar's events.
import type { CalendarClient } from "../../contracts/calendar-client.ts";
import { NotBuilt } from "../not-built.ts";
import type { FetchFn, TokenProvider } from "./token.ts";

export function createCalendarClient(_deps: { token: TokenProvider; doFetch?: FetchFn }): CalendarClient {
  return {
    async listEvents() {
      throw new NotBuilt("Calendar read");
    },
  };
}
