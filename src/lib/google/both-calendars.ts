// The work and personal calendars read as one. If either can't be read, the read fails and the message names it.
import type { CalendarClient, RawEvent } from "../../contracts/calendar-client.ts";
import { GoogleError, googleMessage } from "./errors.ts";

export function bothCalendars(work: CalendarClient, personal: CalendarClient): CalendarClient {
  return {
    async listEvents(query) {
      const read = (name: string, client: CalendarClient) =>
        client.listEvents(query).catch((err) => {
          throw new GoogleError(`${name} calendar: ${googleMessage(err, "it didn't load. Refresh to try again.")}`);
        });
      const all = (await Promise.all([read("Work", work), read("Personal", personal)])).flat();
      // Each calendar marks only its own address as the owner's. Her other address is never a guest.
      const own = new Set(all.flatMap((e) => e.attendees).filter((a) => a.self).map((a) => a.email.toLowerCase()));
      const events = new Map<string, RawEvent>();
      for (const e of all) {
        const key = `${e.uid} ${Date.parse(e.startsAt)}`; // instances of a recurring event share a uid
        if (events.has(key) || e.attendees.some((a) => a.self && a.response === "declined")) continue;
        events.set(key, { ...e, attendees: e.attendees.filter((a) => a.self || !own.has(a.email.toLowerCase())) });
      }
      return [...events.values()].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
    },
  };
}
