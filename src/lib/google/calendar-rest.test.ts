import { test } from "node:test";
import assert from "node:assert/strict";
import { GoogleSignInNeeded } from "../../contracts/tasks-client.ts";
import { allowedCall, createCalendarClient } from "./calendar-rest.ts";
import { GoogleError } from "./errors.ts";
import type { TokenProvider } from "./token.ts";

const EVENTS = "/calendar/v3/calendars/primary/events";
const from = new Date(2026, 11, 14, 0, 0);
const to = new Date(2026, 11, 15, 0, 0);

function setup(handler: (url: URL) => Response) {
  const calls: { method: string; url: URL; auth: string | null }[] = [];
  const invalidated: string[] = [];
  let n = 0;
  const token: TokenProvider = { get: async () => `invented-access-${++n}`, invalidate: (t) => void invalidated.push(t) };
  const client = createCalendarClient({
    account: "work",
    token,
    doFetch: async (url, init) => {
      const u = new URL(url);
      calls.push({ method: init?.method ?? "GET", url: u, auth: new Headers(init?.headers).get("authorization") });
      return handler(u);
    },
  });
  return { client, calls, invalidated };
}

test("the one allowed call is a GET of the primary calendar's events", () => {
  assert.equal(allowedCall("GET", EVENTS), true);
  for (const [method, path] of [
    ["POST", EVENTS], ["PATCH", EVENTS], ["DELETE", EVENTS],
    ["GET", "/calendar/v3/calendars/other/events"], ["GET", `${EVENTS}/abc`], ["GET", "/calendar/v3/users/me/calendarList"], ["GET", "/calendar/v3/calendars/primary"], ["GET", "/tasks/v1/lists"],
  ] as const) assert.equal(allowedCall(method, path), false, `${method} ${path}`);
});

test("the read asks for single events in start order within the window and sends the bearer token", async () => {
  const { client, calls } = setup(() => Response.json({ items: [] }));
  await client.listEvents({ from, to });
  assert.equal(calls.length, 1);
  const { url, method, auth } = calls[0];
  assert.equal(method, "GET");
  assert.equal(url.pathname, EVENTS);
  assert.equal(url.searchParams.get("singleEvents"), "true");
  assert.equal(url.searchParams.get("orderBy"), "startTime");
  assert.equal(url.searchParams.get("timeMin"), from.toISOString());
  assert.equal(url.searchParams.get("timeMax"), to.toISOString());
  assert.equal(auth, "Bearer invented-access-1");
});

test("cancelled events are dropped, all-day events are flagged, and attendees map across", async () => {
  const { client } = setup(() =>
    Response.json({
      items: [
        { id: "e1", iCalUID: "uid-1", status: "confirmed", summary: " Review ", start: { dateTime: "2026-12-14T11:00:00-05:00" }, end: { dateTime: "2026-12-14T11:30:00-05:00" }, attendees: [
          { email: "me@owner.example", self: true, responseStatus: "accepted" },
          { email: "pat@acme.example", displayName: "Pat Doe", responseStatus: "tentative" },
          { email: "room@resource.calendar.google.com", resource: true, responseStatus: "accepted" },
          { displayName: "No address" },
        ] },
        { id: "e2", status: "cancelled", summary: "Gone", start: { dateTime: "2026-12-14T12:00:00-05:00" }, end: { dateTime: "2026-12-14T12:30:00-05:00" } },
        { id: "e3", summary: "Offsite", start: { date: "2026-12-14" }, end: { date: "2026-12-15" } },
        { id: "e4", start: { dateTime: "2026-12-14T15:00:00-05:00" }, end: { dateTime: "2026-12-14T15:30:00-05:00" } },
      ],
    }),
  );
  const events = await client.listEvents({ from, to });
  assert.deepEqual(events.map((e) => e.id), ["e1", "e3", "e4"]);
  assert.deepEqual(events[0], {
    id: "e1", uid: "uid-1", title: "Review", startsAt: "2026-12-14T11:00:00-05:00", endsAt: "2026-12-14T11:30:00-05:00", allDay: false,
    attendees: [
      { email: "me@owner.example", name: null, self: true, response: "accepted" },
      { email: "pat@acme.example", name: "Pat Doe", self: false, response: "tentative" },
    ],
  });
  assert.equal(events[1].uid, "e3"); // no iCalUID: the event's own ID
  assert.equal(events[1].allDay, true);
  assert.equal(events[1].startsAt, new Date(2026, 11, 14).toISOString()); // local midnight of its first day
  assert.equal(events[1].endsAt, new Date(2026, 11, 15).toISOString());
  assert.deepEqual(events[1].attendees, []);
  assert.equal(events[2].title, "(No title)");
});

test("pages are followed, and a list that never ends fails instead of looking short", async () => {
  const pages = setup((u) => {
    const token = u.searchParams.get("pageToken");
    return Response.json(token ? { items: [{ id: "b", start: { dateTime: "2026-12-14T10:00:00Z" }, end: { dateTime: "2026-12-14T11:00:00Z" } }] } : { items: [{ id: "a", start: { dateTime: "2026-12-14T09:00:00Z" }, end: { dateTime: "2026-12-14T10:00:00Z" } }], nextPageToken: "p2" });
  });
  assert.deepEqual((await pages.client.listEvents({ from, to })).map((e) => e.id), ["a", "b"]);
  assert.equal(pages.calls.length, 2);

  const endless = setup(() => Response.json({ items: [], nextPageToken: "more" }));
  await assert.rejects(endless.client.listEvents({ from, to }), GoogleError);
  assert.equal(endless.calls.length, 4);
});

test("a 401 retries once with a fresh token, then asks for sign-in", async () => {
  let first = true;
  const retried = setup(() => (first ? ((first = false), new Response("", { status: 401 })) : Response.json({ items: [] })));
  assert.deepEqual(await retried.client.listEvents({ from, to }), []);
  assert.equal(retried.calls.length, 2);
  assert.deepEqual(retried.invalidated, ["invented-access-1"]);
  assert.equal(retried.calls[1].auth, "Bearer invented-access-2");

  const refused = setup(() => new Response("", { status: 401 }));
  await assert.rejects(refused.client.listEvents({ from, to }), (err) => err instanceof GoogleSignInNeeded && err.account === "work");
  assert.equal(refused.calls.length, 2);
});

test("other failures become plain Google errors that carry no response body", async () => {
  const down = setup(() => new Response("secret detail", { status: 503 }));
  await assert.rejects(down.client.listEvents({ from, to }), (err) => err instanceof GoogleError && err.message === "Google Calendar answered 503.");
  const client = createCalendarClient({ account: "work", token: { get: async () => "t", invalidate: () => {} }, doFetch: async () => { throw new Error("socket detail"); } });
  await assert.rejects(client.listEvents({ from, to }), (err) => err instanceof GoogleError && !/socket/.test(err.message));
});

test("a sign-in without Calendar access asks for sign-in, and any other 403 stays a plain error", async () => {
  const scope = setup(() => new Response("", { status: 403, headers: { "www-authenticate": 'Bearer realm="x", error="insufficient_scope"' } }));
  await assert.rejects(scope.client.listEvents({ from, to }), (err) => err instanceof GoogleSignInNeeded && err.account === "work");
  const limited = setup(() => new Response("", { status: 403 }));
  await assert.rejects(limited.client.listEvents({ from, to }), (err) => err instanceof GoogleError && err.message === "Google Calendar answered 403.");
});

test("a reply that is cut off is an error, never an empty calendar", async () => {
  const cut = setup(() => new Response('{"items":[{"id":"e1"'));
  await assert.rejects(cut.client.listEvents({ from, to }), (err) => err instanceof GoogleError && /couldn't be read/.test(err.message));
});
