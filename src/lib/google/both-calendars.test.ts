import { test } from "node:test";
import assert from "node:assert/strict";
import type { RawAttendee, RawEvent } from "../../contracts/calendar-client.ts";
import { GoogleSignInNeeded } from "../../contracts/tasks-client.ts";
import { bothCalendars } from "./both-calendars.ts";
import { GoogleError } from "./errors.ts";

const query = { from: new Date(2026, 11, 14), to: new Date(2026, 11, 15) };
const person = (email: string, self = false, response: RawAttendee["response"] = "accepted"): RawAttendee => ({ email, name: null, self, response });
const event = (id: string, startsAt: string, attendees: RawAttendee[] = [], uid = id): RawEvent => ({ id, uid, title: id, startsAt, endsAt: startsAt, allDay: false, attendees });
const read = (work: RawEvent[], personal: RawEvent[]) => bothCalendars({ listEvents: async () => work }, { listEvents: async () => personal }).listEvents(query);
const ids = (events: RawEvent[]) => events.map((e) => e.id);

const AT = "2026-12-14T11:00:00-05:00";
const SAME_AT = "2026-12-14T16:00:00Z"; // the same instant, written in another zone

test("both calendars come back as one list in start order", async () => {
  assert.deepEqual(ids(await read([event("w", AT)], [event("late", "2026-12-14T19:00:00Z"), event("early", "2026-12-14T14:00:00Z")])), ["early", "w", "late"]);
});

test("an event on both calendars is listed once, and instances of a recurring event stay separate", async () => {
  const later = "2026-12-14T15:00:00-05:00";
  assert.deepEqual(ids(await read([event("w1", AT, [], "u"), event("w2", later, [], "u")], [event("p1", SAME_AT, [], "u")])), ["w1", "w2"]);
});

test("the owner's address on one calendar is never a guest on the other", async () => {
  const [e] = await read(
    [event("w", AT, [person("me@work.example", true), person("Me@home.example"), person("pat@acme.example")], "u")],
    [event("p", AT, [person("me@work.example"), person("me@home.example", true), person("pat@acme.example")], "u")],
  );
  assert.deepEqual(e.attendees.map((a) => a.email), ["me@work.example", "pat@acme.example"]);
});

test("declining on one calendar keeps the meeting, and declining on both drops it", async () => {
  const both = (home: RawAttendee["response"]) => read([event("w", AT, [person("me@work.example", true, "declined")], "u")], [event("p", AT, [person("me@home.example", true, home)], "u")]);
  assert.deepEqual(ids(await both("accepted")), ["p"]);
  assert.deepEqual(await both("declined"), []);
});

test("if either calendar can't be read, the read fails and names it", async () => {
  const client = bothCalendars({ listEvents: async () => [event("w", AT)] }, { listEvents: async () => { throw new GoogleSignInNeeded("mail"); } });
  await assert.rejects(client.listEvents(query), (err) => err instanceof GoogleError && /^Personal calendar: .*--sign-in/.test(err.message));
});
