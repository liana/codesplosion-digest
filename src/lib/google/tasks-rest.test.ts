import { test } from "node:test";
import assert from "node:assert/strict";
import { GoogleSignInNeeded } from "../../contracts/tasks-client.ts";
import { GoogleError } from "./errors.ts";
import { allowedCall, createTasksClient } from "./tasks-rest.ts";
import type { TokenProvider } from "./token.ts";

type Call = { method: string; url: URL; body: Record<string, string> | null };

type List = { id: string; title: string };
const MONTH: List[] = [{ id: "M1", title: "December 2026" }];

const isOpenRead = (c: Call) => c.method === "GET" && c.url.searchParams.get("showCompleted") === "false";
// Answers every open read with these tasks and everything else with nothing, so writes to them can find their list.
const holding = (...ids: string[]) => (c: Call) => Response.json(isOpenRead(c) ? { items: ids.map((id) => ({ id, status: "needsAction" })) } : {});
const patches = (calls: Call[]) => calls.filter((c) => c.method === "PATCH");

// `lists` answers the task-lists read; the handler answers everything else.
function setup(handler: (call: Call) => Response, list: "live" | "test" = "live", lists: List[] = MONTH) {
  const calls: Call[] = [];
  let invalidated = 0;
  const invalidatedWith: string[] = [];
  const token: TokenProvider = { get: async () => "invented-access", invalidate: (t) => (invalidated++, invalidatedWith.push(t), undefined) };
  const client = createTasksClient({
    token,
    list,
    doFetch: async (url, init) => {
      const call = { method: init?.method ?? "GET", url: new URL(url), body: init?.body ? JSON.parse(init.body as string) : null };
      calls.push(call);
      return call.url.pathname.endsWith("/users/@me/lists") && lists.length ? Response.json({ items: lists }) : handler(call);
    },
  });
  return { client, calls, invalidated: () => invalidated, invalidatedWith };
}

const localNoon = (key: string, h: number) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d, h, 0).toISOString();
};

test("list returns open tasks that are undated or due on or before the day (not future-dated ones) and tasks completed that local day, with dates only", async () => {
  const { client, calls } = setup((c) =>
    c.url.searchParams.get("showCompleted") === "false"
      ? Response.json({ items: [
          { id: "a", title: "Open today", status: "needsAction", due: "2026-12-14T00:00:00.000Z" },
          { id: "b", title: "Overdue", status: "needsAction", due: "2026-12-10T00:00:00.000Z" },
          { id: "u", title: "Undated", status: "needsAction" },
          { id: "f", title: "Future", status: "needsAction", due: "2026-12-15T00:00:00.000Z" },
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
    ["u", null, null],
    ["c", "2026-12-14", "2026-12-14"],
  ]);
  const open = calls.find((c) => c.url.searchParams.get("showCompleted") === "false")!;
  assert.equal(open.url.pathname, "/tasks/v1/lists/M1/tasks");
  assert.equal(open.url.searchParams.has("dueMax"), false); // dueMax would drop undated tasks; the date filter runs locally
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
  const { client, calls } = setup(holding("t1", "t2"));
  await client.complete("t1");
  await client.setDue("t2", "2026-12-14");
  assert.deepEqual(patches(calls).map((c) => [c.method, c.url.pathname, c.body]), [
    ["PATCH", "/tasks/v1/lists/M1/tasks/t1", { status: "completed" }],
    ["PATCH", "/tasks/v1/lists/M1/tasks/t2", { due: "2026-12-14T00:00:00.000Z" }],
  ]);
});

test("every Google Tasks request is a GET list read or a PATCH of status or due: no other verb or path reaches Tasks", async () => {
  const { client, calls } = setup(holding("t1"), "test", [{ id: "L1", title: "Codesplosion Digest test" }]);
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

test("test mode finds the test list by title and uses only it; a missing test list fails and never falls back to a real list", async () => {
  const found = setup(holding("t1"), "test", [...MONTH, { id: "L1", title: "Codesplosion Digest test" }]);
  await found.client.complete("t1");
  assert.ok(found.calls.every((c) => !c.url.pathname.includes("M1")));
  assert.equal(found.calls.at(-1)!.url.pathname, "/tasks/v1/lists/L1/tasks/t1");

  const missing = setup(holding("t1"), "test", MONTH);
  await assert.rejects(missing.client.complete("t1"), /Codesplosion Digest test/);
  assert.equal(missing.calls.every((c) => c.method === "GET"), true);
});

test("the test list matches even when its title has stray spaces typed in Google Tasks", async () => {
  const spaced = setup(holding("t1"), "test", [...MONTH, { id: "L1", title: " Codesplosion Digest test " }]);
  await spaced.client.complete("t1");
  assert.equal(spaced.calls.at(-1)!.url.pathname, "/tasks/v1/lists/L1/tasks/t1");
});

test("a stale access token is dropped and the call retried once; a second 401 needs sign-in", async () => {
  let first = true;
  const retry = setup((c) => (c.method === "PATCH" && first ? ((first = false), new Response("", { status: 401 })) : holding("t1")(c)));
  await retry.client.complete("t1");
  assert.equal(retry.invalidated(), 1);
  assert.deepEqual(retry.invalidatedWith, ["invented-access"]); // names the token that was rejected
  assert.equal(patches(retry.calls).length, 2);

  const dead = setup(() => new Response("", { status: 401 }));
  await assert.rejects(dead.client.complete("t1"), GoogleSignInNeeded);
});

test("a Google error names the status and nothing else", async () => {
  const { client } = setup(() => Response.json({ error: { message: "secret detail" } }, { status: 500 }));
  await assert.rejects(client.complete("t1"), (e: Error) => e instanceof GoogleError && e.message === "Google Tasks answered 500.");
});

const DAY = { dueOnOrBefore: "2026-12-14", completedOn: "2026-12-14" };

test("a list longer than the page cap fails instead of returning a short list", async () => {
  const { client } = setup((c) =>
    c.url.searchParams.get("showCompleted") === "true"
      ? Response.json({})
      : Response.json({ items: [{ id: "a", status: "needsAction", due: "2026-12-14T00:00:00.000Z" }], nextPageToken: "more" }),
  );
  await assert.rejects(client.list(DAY), (e: Error) => e instanceof GoogleError && /more tasks/.test(e.message));
});

test("skipCompleted leaves out the completed-today query", async () => {
  const { client, calls } = setup(() => Response.json({ items: [{ id: "a", status: "needsAction", due: "2026-12-14T00:00:00.000Z" }] }));
  const query: Parameters<typeof client.list>[0] & { skipCompleted: boolean } = { ...DAY, skipCompleted: true };
  assert.deepEqual((await client.list(query)).map((t) => t.id), ["a"]);
  const reads = calls.filter((c) => c.url.pathname.endsWith("/tasks"));
  assert.equal(reads.length, 1);
  assert.equal(reads[0].url.searchParams.get("showCompleted"), "false");
});

test("the write allowlist takes only status completed, a reopen that clears completed, or a midnight-UTC due, alone in the body", () => {
  const path = "/tasks/v1/lists/@default/tasks/t1";
  assert.equal(allowedCall("PATCH", path, { status: "completed" }), true);
  assert.equal(allowedCall("PATCH", path, { due: "2026-12-15T00:00:00.000Z" }), true);
  assert.equal(allowedCall("PATCH", path, { status: "needsAction", completed: null }), true);
  assert.equal(allowedCall("PATCH", path, { status: "needsAction" }), false);
  assert.equal(allowedCall("PATCH", path, { status: "needsAction", completed: "2026-12-14T09:00:00.000Z" }), false);
  assert.equal(allowedCall("PATCH", path, { status: "needsAction", title: "Renamed" }), false);
  assert.equal(allowedCall("PATCH", path, { status: "completed", due: "2026-12-15T00:00:00.000Z" }), false);
  assert.equal(allowedCall("PATCH", path, { title: "Renamed" }), false);
  assert.equal(allowedCall("PATCH", path, { due: "2026-12-15" }), false);
  assert.equal(allowedCall("PATCH", path, { due: "2026-12-15T09:00:00.000Z" }), false);
  assert.equal(allowedCall("PATCH", path, {}), false);
  assert.equal(allowedCall("PATCH", path, undefined), false);
  assert.equal(allowedCall("DELETE", path, undefined), false);
  assert.equal(allowedCall("POST", path, { status: "completed" }), false);
  assert.equal(allowedCall("GET", "/tasks/v1/lists/@default/tasks", undefined), true);
  assert.equal(allowedCall("GET", "/tasks/v1/lists/@default/tasks", { x: "1" }), false);
  assert.equal(allowedCall("GET", "/other/lists/@default/tasks", undefined), false);
});

test('task ids of "." and ".." never reach Google, and a malformed due date is refused', async () => {
  const { client, calls } = setup(holding("t1", ".", ".."));
  for (const id of [".", ".."]) {
    await assert.rejects(client.complete(id), /Refusing/, id);
    await assert.rejects(client.setDue(id, "2026-12-15"), /Refusing/, id);
  }
  await assert.rejects(client.setDue("t1", "later"), /Refusing/);
  assert.equal(patches(calls).length, 0);
});

test("DIGEST_TASK_LIST set to anything but exactly test is an error; unset means live", async () => {
  const saved = process.env.DIGEST_TASK_LIST;
  const withEnv = async (value: string | undefined, run: () => Promise<void>) => {
    if (value === undefined) delete process.env.DIGEST_TASK_LIST;
    else process.env.DIGEST_TASK_LIST = value;
    try {
      await run();
    } finally {
      if (saved === undefined) delete process.env.DIGEST_TASK_LIST;
      else process.env.DIGEST_TASK_LIST = saved;
    }
  };
  const build = (calls: Call[]) => createTasksClient({ token: { get: async () => "t", invalidate: () => {} }, doFetch: async (url, init) => {
    const call: Call = { method: init?.method ?? "GET", url: new URL(url), body: null };
    calls.push(call);
    return call.url.pathname.endsWith("/lists") ? Response.json({ items: MONTH }) : holding("t1")(call);
  } });
  for (const bad of ["TEST", "test ", "live", "1", ""]) {
    await withEnv(bad, async () => {
      const calls: Call[] = [];
      await assert.rejects(build(calls).complete("t1"), /DIGEST_TASK_LIST/, JSON.stringify(bad));
      assert.equal(calls.length, 0);
    });
  }
  await withEnv(undefined, async () => {
    const calls: Call[] = [];
    await build(calls).complete("t1");
    assert.deepEqual(patches(calls).map((c) => c.url.pathname), ["/tasks/v1/lists/M1/tasks/t1"]);
  });
});

test("a task completed at 23:30 local counts as completed on that local day, even when UTC is already the next day", async () => {
  const savedTz = process.env.TZ;
  process.env.TZ = "America/New_York"; // 23:30 EST on 12-14 is 04:30Z on 12-15
  try {
    const { client, calls } = setup((c) =>
      c.url.searchParams.get("showCompleted") === "true"
        ? Response.json({ items: [{ id: "late", title: "Late", status: "completed", due: "2026-12-14T00:00:00.000Z", completed: "2026-12-15T04:30:00.000Z" }] })
        : Response.json({}),
    );
    const tasks = await client.list(DAY);
    assert.deepEqual(tasks.map((t) => [t.id, t.completedOn]), [["late", "2026-12-14"]]);
    const done = calls.find((c) => c.url.searchParams.get("showCompleted") === "true")!;
    assert.equal(done.url.searchParams.get("completedMin"), "2026-12-14T05:00:00.000Z");
    assert.equal(done.url.searchParams.get("completedMax"), "2026-12-15T05:00:00.000Z");
  } finally {
    if (savedTz === undefined) delete process.env.TZ;
    else process.env.TZ = savedTz;
  }
});

const LISTS: List[] = [
  { id: "JAN", title: "January 2027" },
  { id: "IDEAS", title: "Blog Ideas" },
  { id: "TEST", title: "Codesplosion Digest test" },
  { id: "DEC", title: " december 2026 " },
];
const LIVE_TASKS: Record<string, { open: object[]; done: object[] }> = {
  JAN: { open: [{ id: "j1", title: "January task", status: "needsAction" }], done: [] },
  DEC: { open: [{ id: "d1", title: "December leftover", status: "needsAction" }], done: [{ id: "d2", title: "Shipped", status: "completed", completed: localNoon("2026-12-14", 9) }] },
};
const months = (c: Call) => {
  const id = c.url.pathname.split("/")[4];
  return Response.json(c.method === "PATCH" ? {} : { items: isOpenRead(c) ? LIVE_TASKS[id].open : LIVE_TASKS[id].done });
};

test("live reads every month list, oldest month first, and no other list", async () => {
  const { client, calls } = setup(months, "live", LISTS);
  assert.deepEqual((await client.list(DAY)).map((t) => [t.id, t.completedOn]), [["d1", null], ["j1", null], ["d2", "2026-12-14"]]);
  assert.ok(calls.every((c) => !/IDEAS|TEST/.test(c.url.pathname)));
});

test("each write goes to the list that holds the task, with or without a read first", async () => {
  const read = setup(months, "live", LISTS);
  await read.client.list(DAY);
  const before = read.calls.length;
  await read.client.reopen("d2");
  await read.client.complete("j1");
  assert.deepEqual(read.calls.slice(before).map((c) => c.url.pathname), ["/tasks/v1/lists/DEC/tasks/d2", "/tasks/v1/lists/JAN/tasks/j1"]);

  const fresh = setup(months, "live", LISTS); // after a restart
  await fresh.client.complete("d1");
  assert.deepEqual(patches(fresh.calls).map((c) => c.url.pathname), ["/tasks/v1/lists/DEC/tasks/d1"]);
});

test("a task in no month list is never written, and no month list at all is a plain error", async () => {
  const { client, calls } = setup(months, "live", LISTS);
  await assert.rejects(client.complete("elsewhere"), /isn't in your task lists/);
  assert.equal(patches(calls).length, 0);
  const none = setup(months, "live", [{ id: "IDEAS", title: "Blog Ideas" }, { id: "X", title: "Smarch 2027" }]);
  await assert.rejects(none.client.list(DAY), /named for a month/);
});
