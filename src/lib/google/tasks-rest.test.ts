import { test } from "node:test";
import assert from "node:assert/strict";
import { GoogleSignInNeeded } from "../../contracts/tasks-client.ts";
import { GoogleError } from "./errors.ts";
import { createTasksClient } from "./tasks-rest.ts";
import type { TokenProvider } from "./token.ts";

type Call = { method: string; url: URL; body: Record<string, string> | null };

function setup(handler: (call: Call) => Response, list: "live" | "test" = "live") {
  const calls: Call[] = [];
  let invalidated = 0;
  const token: TokenProvider = { get: async () => "invented-access", invalidate: () => void invalidated++ };
  const client = createTasksClient({
    token,
    list,
    doFetch: async (url, init) => {
      const call = { method: init?.method ?? "GET", url: new URL(url), body: init?.body ? JSON.parse(init.body as string) : null };
      calls.push(call);
      return handler(call);
    },
  });
  return { client, calls, invalidated: () => invalidated };
}

const localNoon = (key: string, h: number) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d, h, 0).toISOString();
};

test("list returns open tasks due on or before the day and tasks completed that local day, with dates only", async () => {
  const { client, calls } = setup((c) =>
    c.url.searchParams.get("showCompleted") === "false"
      ? Response.json({ items: [
          { id: "a", title: "Open today", status: "needsAction", due: "2026-12-14T00:00:00.000Z" },
          { id: "b", title: "Overdue", status: "needsAction", due: "2026-12-10T00:00:00.000Z" },
        ] })
      : Response.json({ items: [
          { id: "c", title: "Done today", status: "completed", due: "2026-12-14T00:00:00.000Z", completed: localNoon("2026-12-14", 9) },
          { id: "d", title: "Done yesterday", status: "completed", completed: localNoon("2026-12-13", 9) },
        ] }),
  );
  const tasks = await client.list({ dueOnOrBefore: "2026-12-14", completedOn: "2026-12-14" });
  assert.deepEqual(tasks.map((t) => [t.id, t.due, t.completedOn]), [
    ["a", "2026-12-14", null],
    ["b", "2026-12-10", null],
    ["c", "2026-12-14", "2026-12-14"],
  ]);
  const open = calls.find((c) => c.url.searchParams.get("showCompleted") === "false")!;
  assert.equal(open.url.pathname, "/tasks/v1/lists/@default/tasks");
  assert.equal(open.url.searchParams.get("dueMax"), "2026-12-14T23:59:59.999Z");
});

test("list follows page tokens", async () => {
  let page = 0;
  const { client } = setup((c) => {
    if (c.url.searchParams.get("showCompleted") === "true") return Response.json({});
    return page++ === 0
      ? Response.json({ items: [{ id: "a", status: "needsAction", due: "2026-12-14T00:00:00.000Z" }], nextPageToken: "p2" })
      : Response.json({ items: [{ id: "b", status: "needsAction", due: "2026-12-14T00:00:00.000Z" }] });
  });
  assert.deepEqual((await client.list({ dueOnOrBefore: "2026-12-14", completedOn: "2026-12-14" })).map((t) => t.id), ["a", "b"]);
});

test("complete and setDue are single PATCH calls with only the one field", async () => {
  const { client, calls } = setup(() => Response.json({}));
  await client.complete("t1");
  await client.setDue("t2", "2026-12-14");
  assert.deepEqual(calls.map((c) => [c.method, c.url.pathname, c.body]), [
    ["PATCH", "/tasks/v1/lists/@default/tasks/t1", { status: "completed" }],
    ["PATCH", "/tasks/v1/lists/@default/tasks/t2", { due: "2026-12-14T00:00:00.000Z" }],
  ]);
});

test("every Google Tasks request is a GET list read or a PATCH of status or due: no other verb or path reaches Tasks", async () => {
  const { client, calls } = setup((c) => Response.json(c.url.pathname.endsWith("/lists") ? { items: [{ id: "L1", title: "Codesplosion Digest test" }] } : {}), "test");
  await client.list({ dueOnOrBefore: "2026-12-14", completedOn: "2026-12-14" });
  await client.complete("t1");
  await client.setDue("t1", "2026-12-15");
  assert.ok(calls.length > 0);
  for (const c of calls) {
    assert.ok(c.method === "GET" || c.method === "PATCH", `unexpected verb ${c.method}`);
    if (c.method === "PATCH") {
      assert.match(c.url.pathname, /^\/tasks\/v1\/lists\/[^/]+\/tasks\/[^/]+$/);
      assert.equal(Object.keys(c.body ?? {}).length, 1);
      assert.ok("status" in c.body! || "due" in c.body!);
    } else {
      assert.match(c.url.pathname, /^\/tasks\/v1\/(users\/@me\/lists|lists\/[^/]+\/tasks)$/);
    }
  }
});

test("test mode finds the test list by title and uses only it; a missing test list fails and never falls back to the default", async () => {
  const found = setup((c) => Response.json(c.url.pathname.endsWith("/lists") ? { items: [{ id: "L0", title: "My Tasks" }, { id: "L1", title: "Codesplosion Digest test" }] } : {}), "test");
  await found.client.complete("t1");
  assert.ok(found.calls.every((c) => !c.url.pathname.includes("@default")));
  assert.equal(found.calls.at(-1)!.url.pathname, "/tasks/v1/lists/L1/tasks/t1");

  const missing = setup(() => Response.json({ items: [{ id: "L0", title: "My Tasks" }] }), "test");
  await assert.rejects(missing.client.complete("t1"), /Codesplosion Digest test/);
  assert.equal(missing.calls.every((c) => c.method === "GET"), true);
});

test("a stale access token is dropped and the call retried once; a second 401 needs sign-in", async () => {
  let first = true;
  const retry = setup(() => (first ? ((first = false), new Response("", { status: 401 })) : Response.json({})));
  await retry.client.complete("t1");
  assert.equal(retry.invalidated(), 1);
  assert.equal(retry.calls.length, 2);

  const dead = setup(() => new Response("", { status: 401 }));
  await assert.rejects(dead.client.complete("t1"), GoogleSignInNeeded);
});

test("a Google error names the status and nothing else", async () => {
  const { client } = setup(() => Response.json({ error: { message: "secret detail" } }, { status: 500 }));
  await assert.rejects(client.complete("t1"), (e: Error) => e instanceof GoogleError && e.message === "Google Tasks answered 500.");
});
