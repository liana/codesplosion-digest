// Slice 3b: invented Google Calendar for both accounts. Answers only the one read the app makes: GET the primary calendar's events.
// Today's events cover every case a dossier has to decide (a meeting, a personal address, solo, declined, all-day, cancelled, a room only),
// and the next business day has one meeting for tomorrow's priority.
const json = (body, status = 200) => Response.json(body, { status });
const accountOf = (init) => ({ "Bearer invented-access-token": "work", "Bearer invented-mail-access-token": "personal" })[new Headers(init?.headers).get("authorization")];

const pad = (n) => String(n).padStart(2, "0");
const offset = (d) => {
  const off = -d.getTimezoneOffset();
  return `${off >= 0 ? "+" : "-"}${pad(Math.floor(Math.abs(off) / 60))}:${pad(Math.abs(off) % 60)}`;
};
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00${offset(d)}`;
const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const at = (dayOffset, hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + dayOffset, h, m, 0, 0);
};
const nextBusinessOffset = () => ({ 5: 3, 6: 2 })[new Date().getDay()] ?? 1;

const SELF = { email: "me@codesplosion.example", self: true, responseStatus: "accepted" };
const person = (name, email, responseStatus = "accepted") => ({ email, displayName: name, responseStatus });

const timed = (id, summary, day, from, to, attendees, extra = {}) => ({ id, summary, start: { dateTime: iso(at(day, from)) }, end: { dateTime: iso(at(day, to)) }, attendees, ...extra });

// The personal calendar: a meeting of its own, a solo entry, and a second copy of the Northwind meeting.
function personalEvents() {
  const self = { email: "someone@example.com", self: true, responseStatus: "accepted" };
  return [
    timed("evt-northwind-copy", "Discovery follow-up", 0, "11:00", "11:30", [self, { ...SELF, self: false }, person("Priya Raman", "priya@northwindhealth.example"), person("Tomás Ortega", "tomas@northwindhealth.example")], { iCalUID: "northwind@invented" }),
    timed("evt-neighbor", "Garden planning", 0, "12:45", "13:15", [self, person("Robin Vale", "robin@garden.example")]),
    timed("evt-dentist", "Dentist", 0, "15:00", "15:30", undefined),
  ];
}

function workEvents() {
  const next = nextBusinessOffset();
  return [
    timed("evt-northwind", "Discovery follow-up", 0, "11:00", "11:30", [SELF, person("Priya Raman", "priya@northwindhealth.example"), person("Tomás Ortega", "tomas@northwindhealth.example")], { iCalUID: "northwind@invented" }),
    timed("evt-coffee", "Coffee chat", 0, "12:00", "12:30", [SELF, person("Jordan Lee", "jordan@gmail.com")]),
    timed("evt-focus", "Focus block", 0, "13:00", "13:45", undefined),
    timed("evt-larkspur", "Sprint review", 0, "14:00", "15:00", [SELF, person("Dana Whitfield", "dana@larkspurlabs.example")]),
    timed("evt-declined", "Vendor sync", 0, "09:00", "09:30", [{ ...SELF, responseStatus: "declined" }, person("Sam Ortiz", "sam@vendor.example")]),
    timed("evt-room", "Room hold", 0, "15:30", "16:00", [SELF, { email: "room-4@resource.calendar.google.com", displayName: "Room 4", resource: true, responseStatus: "accepted" }]),
    timed("evt-cancelled", "Cancelled intro", 0, "10:00", "10:30", [SELF, person("Ana Ruiz", "ana@marlowrobotics.example")], { status: "cancelled" }),
    { id: "evt-allday", summary: "Team offsite", start: { date: dateKey(at(0, "00:00")) }, end: { date: dateKey(at(1, "00:00")) }, attendees: [SELF, person("Dana Whitfield", "dana@larkspurlabs.example")] },
    timed("evt-marlow", "Kickoff with Marlow Robotics", next, "10:00", "11:00", [SELF, person("Ana Ruiz", "ana@marlowrobotics.example")]),
  ];
}

async function calendar(url, init) {
  const account = accountOf(init);
  if (!account) return json({ error: "unauthorized" }, 401);
  if ((init?.method ?? "GET") !== "GET") return json({ error: "the stub answers GET only" }, 405);
  const path = url.pathname.replace("/calendar/v3", "");
  if (path !== "/calendars/primary/events") return json({ error: `the stub does not answer GET ${path}` }, 405);
  const q = url.searchParams;
  if (q.get("singleEvents") !== "true" || q.get("orderBy") !== "startTime") return json({ error: "singleEvents and orderBy=startTime are required" }, 400);
  const min = Date.parse(q.get("timeMin") ?? "");
  const max = Date.parse(q.get("timeMax") ?? "");
  if (Number.isNaN(min) || Number.isNaN(max)) return json({ error: "timeMin and timeMax are required" }, 400);
  const startOf = (e) => (e.start.dateTime ? Date.parse(e.start.dateTime) : Date.parse(`${e.start.date}T00:00:00`));
  const endOf = (e) => (e.end.dateTime ? Date.parse(e.end.dateTime) : Date.parse(`${e.end.date}T00:00:00`));
  const items = (account === "work" ? workEvents() : personalEvents()).filter((e) => startOf(e) < max && endOf(e) > min).sort((a, b) => startOf(a) - startOf(b));
  return json({ items });
}

export const hosts = { "www.googleapis.com": calendar };
