// The seam between the dossier and priority services and Google Calendar (both accounts, calendar.readonly). Slice 3b
// implements it over REST in src/lib/google/calendar-rest.ts; tests replace it with a stub. It is read-only: one list call.
// One account's client throws GoogleSignInNeeded (src/contracts/tasks-client.ts) when its token is missing, revoked or lacks Calendar
// access. Services use both accounts as one client (src/lib/google/both-calendars.ts), which throws a GoogleError naming the calendar.

export type RawAttendee = {
  email: string;
  name: string | null;
  self: boolean; // the calendar owner
  response: "accepted" | "declined" | "tentative" | "needsAction";
};

export type RawEvent = {
  id: string;
  uid: string; // the same on every calendar that holds the event; a recurring event's instances share it
  title: string;
  startsAt: string; // ISO instant; for an all-day event, local midnight of its first day
  endsAt: string;
  allDay: boolean;
  attendees: RawAttendee[]; // empty for a solo entry
};

export interface CalendarClient {
  // Primary-calendar events that overlap [from, to), cancelled ones excluded, in start order. The combined client also drops declined ones.
  listEvents(query: { from: Date; to: Date }): Promise<RawEvent[]>;
}
