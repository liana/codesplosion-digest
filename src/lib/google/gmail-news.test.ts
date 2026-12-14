import { test } from "node:test";
import assert from "node:assert/strict";
import { GoogleError } from "./errors.ts";
import { createGmailCore } from "./gmail.ts";
import { createGmailNewsClient, decodeEntities, parseFrom } from "./gmail-news.ts";

const LABELS = [
  { id: "L_AI", name: "Newsletters/AI News" },
  { id: "L_HC", name: "Newsletters/Healthcare News" },
  { id: "L_OOP", name: "Newsletters/Healthcare News/OOP" },
  { id: "L_OTHER", name: "Family" },
];

const meta = (id: string, internalDate: string, from: string, over: Record<string, unknown> = {}) => ({
  id, labelIds: ["L_HC"], internalDate, snippet: `Snippet ${id}`,
  payload: { headers: [{ name: "Subject", value: `Subject ${id}` }, { name: "From", value: from }, { name: "Date", value: "Mon, 07 Dec 2026 10:00:00 +0000" }] },
  ...over,
});

function setup(messages: Record<string, unknown>, listIds = Object.keys(messages)) {
  const calls: URL[] = [];
  const core = createGmailCore({
    token: { get: async () => "invented-access", invalidate: () => undefined },
    doFetch: async (url) => {
      const u = new URL(url);
      calls.push(u);
      if (u.pathname.endsWith("/labels")) return Response.json({ labels: LABELS });
      if (u.pathname.endsWith("/profile")) return Response.json({ emailAddress: "someone@example.com" });
      if (u.pathname.endsWith("/messages")) return Response.json({ messages: listIds.map((id) => ({ id, threadId: `t${id}` })) });
      const id = u.pathname.split("/").pop()!;
      return messages[id] ? Response.json(messages[id]) : new Response("", { status: 404 });
    },
  });
  return { client: createGmailNewsClient(core), calls };
}

test("listLabel lists exactly the named label with q=after and maxResults, and reads metadata only", async () => {
  const { client, calls } = setup({ a: meta("a", "1000", "Weekly <w@x.example>") });
  const after = new Date("2026-12-01T00:00:00Z");
  await client.listLabel({ label: "Newsletters/Healthcare News", after, max: 7 });
  const list = calls.find((u) => u.pathname.endsWith("/messages"))!;
  assert.deepEqual(list.searchParams.getAll("labelIds"), ["L_HC"]); // not L_OOP: OOP is its own source
  assert.equal(list.searchParams.get("q"), `after:${after.getTime() / 1000}`);
  assert.equal(list.searchParams.get("maxResults"), "7");
  const one = calls.find((u) => u.pathname.endsWith("/messages/a"))!;
  assert.equal(one.searchParams.get("format"), "metadata");
  assert.deepEqual(one.searchParams.getAll("metadataHeaders"), ["Subject", "From", "Date"]);
});

test("listLabel returns subject, parsed sender, internalDate, decoded snippet and Gmail link, newest first, at most max", async () => {
  const { client } = setup({
    old: meta("old", String(Date.parse("2026-12-01T00:00:00Z")), '"Clinic Notes" <notes@clinic.example>'),
    new: meta("new", String(Date.parse("2026-12-05T00:00:00Z")), "bare@clinic.example", { snippet: "Q&amp;A on it&#39;s &lt;b&gt; &quot;rules&quot;" }),
    mid: meta("mid", String(Date.parse("2026-12-03T00:00:00Z")), "Mid <mid@clinic.example>"),
  });
  const got = await client.listLabel({ label: "Newsletters/Healthcare News", after: new Date(0), max: 2 });
  assert.deepEqual(got.map((m) => m.id), ["new", "mid"]);
  assert.deepEqual(got[0], {
    id: "new", subject: "Subject new", senderName: null, senderEmail: "bare@clinic.example", date: "2026-12-05T00:00:00.000Z",
    snippet: `Q&A on it's <b> "rules"`, url: "https://mail.google.com/mail/?authuser=someone%40example.com#all/new",
  });
  const all = await client.listLabel({ label: "Newsletters/Healthcare News", after: new Date(0), max: 5 });
  assert.equal(all[2].senderName, "Clinic Notes");
});

test("a message with no readable date or sender is skipped, and an unknown label fails", async () => {
  const { client } = setup({ ok: meta("ok", "1000", "A <a@x.example>"), nodate: meta("nodate", "", "A <a@x.example>", { payload: { headers: [{ name: "From", value: "A <a@x.example>" }] } }) });
  assert.deepEqual((await client.listLabel({ label: "Newsletters/Healthcare News", after: new Date(0), max: 5 })).map((m) => m.id), ["ok"]);
  await assert.rejects(client.listLabel({ label: "Family", after: new Date(0), max: 5 }), GoogleError);
});

test("parseFrom and decodeEntities", () => {
  assert.deepEqual(parseFrom('"Dr. A, B" <a@x.example>'), { name: "Dr. A, B", email: "a@x.example" });
  assert.deepEqual(parseFrom("<a@x.example>"), { name: null, email: "a@x.example" });
  assert.equal(decodeEntities("&amp;lt; &#x41; &unknown;"), "&lt; A &unknown;");
});

test("a message deleted or trashed since the list is skipped, and the rest still come back", async () => {
  const { client } = setup(
    { ok: meta("ok", "1000", "A <a@x.example>"), trashed: meta("trashed", "2000", "A <a@x.example>", { labelIds: ["L_HC", "TRASH"] }) },
    ["ok", "gone", "trashed"],
  );
  const got = await client.listLabel({ label: "Newsletters/Healthcare News", after: new Date(0), max: 10 });
  assert.deepEqual(got.map((m) => m.id), ["ok"]);
});

test("message reads run at most five at a time", async () => {
  let inFlight = 0;
  let peak = 0;
  const ids = Array.from({ length: 12 }, (_, i) => `m${i}`);
  const core = createGmailCore({
    token: { get: async () => "invented-access", invalidate: () => undefined },
    doFetch: async (url) => {
      const u = new URL(url);
      if (u.pathname.endsWith("/labels")) return Response.json({ labels: LABELS });
      if (u.pathname.endsWith("/profile")) return Response.json({ emailAddress: "someone@example.com" });
      if (u.pathname.endsWith("/messages")) return Response.json({ messages: ids.map((id) => ({ id })) });
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 2));
      inFlight--;
      return Response.json(meta(u.pathname.split("/").pop()!, "1000", "A <a@x.example>"));
    },
  });
  const got = await createGmailNewsClient(core).listLabel({ label: "Newsletters/Healthcare News", after: new Date(0), max: 12 });
  assert.equal(got.length, 12);
  assert.ok(peak <= 5, `peak ${peak}`);
});

test("a subject is cut at 300 characters", async () => {
  const long = "S".repeat(400);
  const { client } = setup({ a: meta("a", "1000", "A <a@x.example>", { payload: { headers: [{ name: "Subject", value: long }, { name: "From", value: "A <a@x.example>" }] } }) });
  const [m] = await client.listLabel({ label: "Newsletters/Healthcare News", after: new Date(0), max: 1 });
  assert.equal(m.subject.length, 300);
});
