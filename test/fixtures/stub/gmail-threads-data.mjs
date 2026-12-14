// Slice 3b: invented client threads under 0.Codesplosion and its sub-labels, for the dossiers. Answers the thread list and a single thread
// (metadata or full) with a Response, or null when the request isn't its own. Dates are relative to the run.
const DAY = 86_400_000;
const b64 = (text) => Buffer.from(text, "utf8").toString("base64url");

const NORTHWIND = ["priya@northwindhealth.example", "tomas@northwindhealth.example"];
const LARKSPUR = ["dana@larkspurlabs.example"];
const JORDAN = ["jordan@gmail.com"];

// Each thread: its label, the people on it, and its messages oldest first. `labelId` ids come from gmail.mjs.
export const THREADS = [
  { id: "a1b2c3d4e501", label: "Label_client_sub", people: NORTHWIND, subject: "Re: Hosting question", daysAgo: 2, messages: [
    { daysAgo: 3, text: "Thanks for the call. Where would the patient data be stored in the pilot?" },
    { daysAgo: 2, text: "I'll need to sign off on where patient data lives before we go further.\nCan you send the hosting outline before Thursday?\n> Thanks for the call. Where would the patient data be stored in the pilot?" },
  ] },
  { id: "a1b2c3d4e502", label: "Label_client_sub", people: NORTHWIND, subject: "Re: Pilot scope", daysAgo: 4, messages: [
    { daysAgo: 4, text: "Thanks for the outline. We would rather start with a fixed-price pilot." },
  ] },
  { id: "a1b2c3d4e503", label: "Label_client", people: NORTHWIND, subject: "Discovery call notes + next steps", daysAgo: 9, messages: [
    { daysAgo: 9, text: "Great talking today. Attaching the intake flow diagram we discussed." },
  ] },
  { id: "a1b2c3d4e504", label: "Label_client", people: LARKSPUR, subject: "Re: Sprint 6 demo", daysAgo: 3, messages: [
    { daysAgo: 3, text: "Can we see the export feature on staging before Thursday?" },
  ] },
  { id: "a1b2c3d4e505", label: "Label_client", people: LARKSPUR, subject: "Search is live", daysAgo: 12, messages: [
    { daysAgo: 12, text: "Nice work on search. The team noticed one sorting issue." },
  ] },
  // Found only by the 90-day search.
  { id: "a1b2c3d4e506", label: "Label_client", people: JORDAN, subject: "Coffee next month", daysAgo: 50, messages: [
    { daysAgo: 50, text: "Happy to talk about how your team handles scheduling.\nI will bring the list of open questions we discussed." },
  ] },
];

const json = (body) => Response.json(body);
const ms = (daysAgo) => String(Date.now() - daysAgo * DAY);

const matches = (thread, query) => {
  const q = query.get("q") ?? "";
  const addresses = [...q.matchAll(/from:(\S+)/g)].map((m) => m[1]);
  const days = Number(q.match(/newer_than:(\d+)d/)?.[1] ?? "0");
  return addresses.some((a) => thread.people.includes(a)) && thread.daysAgo <= days;
};

const message = (thread, m, i, { full }) => ({
  id: `${thread.id}m${i}`,
  threadId: thread.id,
  labelIds: [thread.label],
  internalDate: ms(m.daysAgo),
  snippet: m.text.split("\n")[0].replaceAll("'", "&#39;"),
  payload: full
    ? { mimeType: "multipart/alternative", headers: [], parts: [
        { mimeType: "text/plain", body: { data: b64(m.text) } },
        { mimeType: "text/html", body: { data: b64(`<p>${m.text.split("\n").join("<br>")}</p>`) } },
      ] }
    : { headers: [{ name: "Subject", value: thread.subject }] },
});

export async function answer(path, query) {
  if (path === "/threads") {
    const label = query.get("labelIds");
    const max = Number(query.get("maxResults") ?? "10");
    const threads = THREADS.filter((t) => t.label === label && matches(t, query)).sort((a, b) => a.daysAgo - b.daysAgo).slice(0, max);
    return json({ threads: threads.map((t) => ({ id: t.id, snippet: "", historyId: "1" })), resultSizeEstimate: threads.length });
  }
  const one = path.match(/^\/threads\/([A-Za-z0-9_-]+)$/);
  if (one) {
    const thread = THREADS.find((t) => t.id === one[1]);
    if (!thread) return Response.json({ error: "not found" }, { status: 404 });
    const full = query.get("format") === "full";
    return json({ id: thread.id, messages: thread.messages.map((m, i) => message(thread, m, i, { full })) });
  }
  return null;
}
