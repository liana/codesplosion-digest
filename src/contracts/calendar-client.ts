// The seam between the dossier and priority services and Google Calendar (the work account, calendar.readonly). Slice 3b
// implements it over REST in src/lib/google/calendar-rest.ts; tests replace it with a stub. It is read-only: one list call.
// It throws GoogleSignInNeeded("work") (src/contracts/tasks-client.ts) when the work token is missing or revoked.

export type RawAttendee = {
  email: string;
  name: string | null;
  self: boolean; // the calendar owner
  response: "accepted" | "declined" | "tentative" | "needsAction";
};

export type RawEvent = {
  id: string;
  title: string;
  startsAt: string; // ISO instant; for an all-day event, local midnight of its first day
  endsAt: string;
  allDay: boolean;
  attendees: RawAttendee[]; // empty for a solo entry
};

export interface CalendarClient {
  // Events on the primary calendar that overlap [from, to), cancelled ones excluded, in start order.
  listEvents(query: { from: Date; to: Date }): Promise<RawEvent[]>;
}
