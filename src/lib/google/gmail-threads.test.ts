import { test } from "node:test";
import assert from "node:assert/strict";
import { DOSSIER } from "../../config/dossier.ts";
import { createGmailCore } from "./gmail.ts";
import { createGmailThreadsClient, threadQuery } from "./gmail-threads.ts";

const LABELS = [
  { id: "L_CLIENT", name: "0.Codesplosion" },
  { id: "L_SUB", name: "0.Codesplosion/Acme" },
  { id: "L_AI", name: "Newsletters/AI News" },
  { id: "L_FAMILY", name: "Family" },
];
const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64url");
const T = (daysAgo: number) => String(Date.UTC(2026, 11, 14) - daysAgo * 86_400_000);

type Thread = { id: string; label: string; subject: string; messages: { at: string; snippet: string; payload?: unknown }[] };

function setup(threads: Thread[]) {
  const calls: URL[] = [];
  const core = createGmailCore({
    token: { get: async () => "invented-access", invalidate: () => {} },
    doFetch: async (url) => {
      const u = new URL(url);
      calls.push(u);
      if (u.pathname.endsWith("/labels")) return Response.json({ labels: LABELS });
      if (u.pathname.endsWith("/profile")) return Response.json({ emailAddress: "someone@example.com" });
      if (u.pathname.endsWith("/threads")) {
        const label = u.searchParams.get("labelIds");
        return Response.json({ threads: threads.filter((t) => t.label === label).map((t) => ({ id: t.id })) });
      }
      const one = u.pathname.match(/\/threads\/([^/]+)$/);
      const thread = threads.find((t) => t.id === one?.[1]);
      if (!thread) return new Response("", { status: 404 });
      return Response.json({
        id: thread.id,
        messages: thread.messages.map((m) => ({ labelIds: [thread.label], internalDate: m.at, snippet: m.snippet, payload: m.payload ?? { headers: [{ name: "Subject", value: thread.subject }] } })),
      });
    },
  });
  return { client: createGmailThreadsClient(core), calls };
}

test("the search query names each address in from, to and cc, within the window", () => {
  assert.equal(threadQuery(["a@x.example", "b@y.example"], 30), "{from:a@x.example to:a@x.example cc:a@x.example from:b@y.example to:b@y.example cc:b@y.example} newer_than:30d");
});

test("one list per client label, merged by thread, newest first, with subject, opening line and a Gmail link", async () => {
  const { client, calls } = setup([
    { id: "t1", label: "L_CLIENT", subject: "Older", messages: [{ at: T(10), snippet: "Old news" }] },
    { id: "t2", label: "L_SUB", subject: "Newest", messages: [{ at: T(5), snippet: "first" }, { at: T(1), snippet: "It&#39;s ready" }] },
    { id: "t3", label: "L_SUB", subject: "Middle", messages: [{ at: T(6), snippet: "Mid" }] },
    { id: "tx", label: "L_FAMILY", subject: "Private", messages: [{ at: T(0), snippet: "never read" }] },
  ]);
  const found = await client.searchThreads({ addresses: ["pat@acme.example"], newerThanDays: 30, max: 2 });
  assert.deepEqual(found.map((t) => t.threadId), ["t2", "t3"]);
  assert.equal(found[0].subject, "Newest");
  assert.equal(found[0].openingLine, "It's ready"); // the newest message's snippet, entity decoded
  assert.equal(found[0].date, new Date(Number(T(1))).toISOString());
  assert.equal(found[0].url, "https://mail.google.com/mail/?authuser=someone%40example.com#all/t2");
  const lists = calls.filter((u) => u.pathname.endsWith("/threads"));
  assert.deepEqual(lists.map((u) => u.searchParams.get("labelIds")).sort(), ["L_CLIENT", "L_SUB"]); // no newsletter or personal label
  assert.equal(lists[0].searchParams.get("q"), "{from:pat@acme.example to:pat@acme.example cc:pat@acme.example} newer_than:30d");
  assert.equal(calls.every((u) => u.pathname.includes("/threads") || /\/(labels|profile)$/.test(u.pathname)), true);
});

test("an address that could change the query is ignored, and no usable address means no search", async () => {
  const { client, calls } = setup([]);
  assert.deepEqual(await client.searchThreads({ addresses: ["x@y.example OR label:private", "{bad}@y.example"], newerThanDays: 30, max: 5 }), []);
  assert.equal(calls.length, 0);
});

test("the thread text reads text/plain parts, newest message first, without quoted replies", async () => {
  const { client } = setup([
    { id: "t1", label: "L_SUB", subject: "S", messages: [
      { at: T(3), snippet: "", payload: { mimeType: "text/plain", body: { data: b64("Can you confirm the hosting region?") } } },
      { at: T(1), snippet: "", payload: { mimeType: "multipart/alternative", parts: [
        { mimeType: "text/plain", body: { data: b64("Confirmed, it is the east region.\n> Can you confirm the hosting region?") } },
        { mimeType: "text/html", body: { data: b64("<p>Confirmed HTML</p>") } },
        { mimeType: "application/pdf", filename: "plan.pdf", body: { data: b64("attachment") } },
      ] } },
    ] },
  ]);
  const { text, truncated } = await client.readThreadText("t1");
  assert.equal(text, "Confirmed, it is the east region.\n\nCan you confirm the hosting region?");
  assert.equal(truncated, false);
});

test("a message with no plain text falls back to its HTML as text", async () => {
  const { client } = setup([
    { id: "t1", label: "L_SUB", subject: "S", messages: [{ at: T(1), snippet: "", payload: { mimeType: "text/html", body: { data: b64("<div>Hello <b>there</b></div><script>alert(1)</script><p>Second line</p>") } } }] },
  ]);
  const { text } = await client.readThreadText("t1");
  assert.match(text, /^Hello there\s+Second line$/);
  assert.doesNotMatch(text, /alert/);
});

test("a long thread is cut at the limit and flagged truncated", async () => {
  const long = "word ".repeat(DOSSIER.threadTextMaxChars);
  const { client } = setup([{ id: "t1", label: "L_SUB", subject: "S", messages: [{ at: T(1), snippet: "", payload: { mimeType: "text/plain", body: { data: b64(long) } } }] }]);
  const { text, truncated } = await client.readThreadText("t1");
  assert.equal(text.length, DOSSIER.threadTextMaxChars);
  assert.equal(truncated, true);
});

test("a thread outside the app's labels is refused", async () => {
  const { client } = setup([{ id: "tx", label: "L_FAMILY", subject: "Private", messages: [{ at: T(1), snippet: "no" }] }]);
  await assert.rejects(client.readThreadText("tx"), /outside the app's labels/);
});

test("a thread the core refuses to return (no allowed message left) is skipped in a search", async () => {
  const { client } = setup([
    { id: "t1", label: "L_SUB", subject: "Kept", messages: [{ at: T(1), snippet: "ok" }] },
    { id: "t2", label: "L_SUB", subject: "Gone", messages: [] },
  ]);
  const found = await client.searchThreads({ addresses: ["pat@acme.example"], newerThanDays: 30, max: 5 });
  assert.deepEqual(found.map((t) => t.threadId), ["t1"]);
});

test("a thread with no internalDate is skipped, never dated 1970, and equal dates keep a fixed order by ID", async () => {
  const { client } = setup([
    { id: "undated", label: "L_SUB", subject: "No date", messages: [{ at: "", snippet: "x" }] },
    { id: "tb", label: "L_SUB", subject: "B", messages: [{ at: T(2), snippet: "b" }] },
    { id: "ta", label: "L_SUB", subject: "A", messages: [{ at: T(2), snippet: "a" }] },
  ]);
  const found = await client.searchThreads({ addresses: ["pat@acme.example"], newerThanDays: 30, max: 5 });
  assert.deepEqual(found.map((t) => t.threadId), ["ta", "tb"]);
  assert.ok(found.every((t) => !t.date.startsWith("1970")));
});
