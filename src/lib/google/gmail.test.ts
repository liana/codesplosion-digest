import { test } from "node:test";
import assert from "node:assert/strict";
import { GoogleSignInNeeded } from "../../contracts/tasks-client.ts";
import { GoogleError } from "./errors.ts";
import { allowedLabelNames, createGmailCore, kindOf } from "./gmail.ts";
import type { TokenProvider } from "./token.ts";

const LABELS = [
  { id: "L_CLIENT", name: "0.Codesplosion" },
  { id: "L_CLIENT_SUB", name: "0.Codesplosion/Acme" },
  { id: "L_AI", name: "Newsletters/AI News" },
  { id: "L_HC", name: "Newsletters/Healthcare News" },
  { id: "L_OOP", name: "Newsletters/Healthcare News/OOP" },
  { id: "L_OTHER", name: "Family" },
  { id: "INBOX", name: "INBOX" },
];

function setup(handler?: (url: URL) => Response | undefined) {
  const calls: { method: string; url: URL }[] = [];
  let invalidated = 0;
  const token: TokenProvider = { get: async () => "invented-access", invalidate: () => void invalidated++ };
  const core = createGmailCore({
    token,
    doFetch: async (url, init) => {
      const u = new URL(url);
      calls.push({ method: init?.method ?? "GET", url: u });
      const custom = handler?.(u);
      if (custom) return custom;
      if (u.pathname.endsWith("/labels")) return Response.json({ labels: LABELS });
      if (u.pathname.endsWith("/profile")) return Response.json({ emailAddress: "someone@example.com" });
      return Response.json({});
    },
  });
  return { core, calls, invalidated: () => invalidated };
}

test("only the configured labels and the client label's sub-labels are allowed", () => {
  assert.deepEqual([...allowedLabelNames(LABELS.map((l) => l.name))].sort(), [
    "0.Codesplosion", "0.Codesplosion/Acme", "Newsletters/AI News", "Newsletters/Healthcare News", "Newsletters/Healthcare News/OOP",
  ]);
});

test("paths outside the allowlist have no kind", () => {
  const base = "/gmail/v1/users/me";
  assert.equal(kindOf(`${base}/messages`), "list");
  assert.equal(kindOf(`${base}/threads/abc_1-2`), "item");
  assert.equal(kindOf(`${base}/labels`), "meta");
  for (const p of [`${base}/drafts`, `${base}/messages/a/attachments/b`, `${base}/messages/send`.replace("send", "a/modify"), `${base}/settings/filters`, "/gmail/v1/users/other/messages"]) {
    assert.equal(kindOf(p), null, p);
  }
});

test("a list must name exactly one allowed label", async () => {
  const { core } = setup();
  await assert.rejects(core.get("/messages", {}), GoogleError);
  await assert.rejects(core.get("/messages", { labelIds: "L_OTHER" }), GoogleError);
  await assert.rejects(core.get("/messages", { labelIds: "INBOX" }), GoogleError);
  await assert.rejects(core.get("/threads", { labelIds: ["L_AI", "L_HC"] }), GoogleError);
  await core.get("/messages", { labelIds: "L_AI", q: "after:2026/12/01" });
  await core.get("/threads", { labelIds: ["L_CLIENT_SUB"] });
});

test("an item outside the app's labels is refused, one inside is returned", async () => {
  const { core } = setup((u) => {
    if (u.pathname.endsWith("/messages/outside")) return Response.json({ id: "outside", labelIds: ["INBOX", "L_OTHER"] });
    if (u.pathname.endsWith("/messages/inside")) return Response.json({ id: "inside", labelIds: ["INBOX", "L_AI"] });
    if (u.pathname.endsWith("/threads/t1")) return Response.json({ id: "t1", messages: [{ labelIds: ["INBOX"] }, { labelIds: ["L_CLIENT_SUB"] }] });
    return undefined;
  });
  await assert.rejects(core.get("/messages/outside"), GoogleError);
  assert.equal((await core.get<{ id: string }>("/messages/inside")).id, "inside");
  assert.equal((await core.get<{ id: string }>("/threads/t1")).id, "t1");
});

test("refuses paths it doesn't know and query strings smuggled into the path", async () => {
  const { core, calls } = setup();
  await assert.rejects(core.get("/drafts"), GoogleError);
  await assert.rejects(core.get("/messages?labelIds=L_OTHER"), GoogleError);
  await assert.rejects(core.get("/messages/../drafts"), GoogleError);
  assert.ok(calls.every((c) => c.method === "GET"));
  assert.ok(calls.every((c) => !c.url.pathname.includes("drafts")));
});

test("labelIds resolves names, with sub-labels on request, and refuses names outside the config", async () => {
  const { core } = setup();
  assert.deepEqual(await core.labelIds(["0.Codesplosion"], { withSublabels: true }), ["L_CLIENT", "L_CLIENT_SUB"]);
  assert.deepEqual(await core.labelIds(["Newsletters/Healthcare News"]), ["L_HC"]);
  await assert.rejects(core.labelIds(["Family"]), GoogleError);
});

test("the labels list is read once and reused", async () => {
  const { core, calls } = setup();
  await core.labelIds(["Newsletters/AI News"]);
  await core.get("/messages", { labelIds: "L_AI" });
  assert.equal(calls.filter((c) => c.url.pathname.endsWith("/labels")).length, 1);
});

test("web links open in the mail account by its own address", async () => {
  const { core } = setup();
  assert.equal(await core.webUrl("18c0ffee"), "https://mail.google.com/mail/?authuser=someone%40example.com#all/18c0ffee");
  await assert.rejects(core.webUrl("x#y"), GoogleError);
});

test("a 401 retries once with a fresh token, then asks for the mail sign-in", async () => {
  let n = 0;
  const { core, invalidated } = setup((u) => (u.pathname.endsWith("/labels") && n++ < 5 ? new Response("", { status: 401 }) : undefined));
  await assert.rejects(core.labelIds(["Newsletters/AI News"]), (err) => err instanceof GoogleSignInNeeded && err.account === "mail");
  assert.equal(invalidated(), 1);
});

test("other failures are plain GoogleErrors with the status only", async () => {
  const { core } = setup((u) => (u.pathname.endsWith("/labels") ? new Response("secret body", { status: 500 }) : undefined));
  await assert.rejects(core.labelIds(["Newsletters/AI News"]), (err) => err instanceof GoogleError && err.message === "Gmail answered 500.");
});
