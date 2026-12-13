// Every slice 2 POST route refuses before it touches a service. Routes load by string path so typecheck passes before they exist.
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { tempDb } from "../db.ts";

const FRI = "2026-12-11";
const ROUTES: { name: string; path: string; valid: Record<string, unknown>; bad: unknown[] }[] = [
  { name: "tasks/complete", path: "tasks/complete", valid: { taskId: "t1" }, bad: [{}, { taskId: "" }, { taskId: 5 }] },
  { name: "tasks/roll-forward", path: "tasks/roll-forward", valid: { date: FRI }, bad: [{}, { date: "Friday" }, { date: 20261211 }] },
  { name: "shutdown", path: "shutdown", valid: { date: FRI }, bad: [{}, { date: "12/11/2026" }] },
  { name: "shipped-note", path: "shipped-note", valid: { date: FRI, note: "Shipped it" }, bad: [{}, { date: FRI }, { date: FRI, note: "x".repeat(281) }, { date: FRI, note: 7 }] },
  { name: "priority", path: "priority", valid: { forDate: FRI, text: "Ship the spec" }, bad: [{}, { forDate: FRI, text: "" }, { forDate: FRI, text: "   " }, { forDate: FRI, text: "x".repeat(201) }, { text: "No date" }] },
];

type Handler = { POST: (req: Request) => Promise<Response> };
const modules = new Map<string, Handler>();

const send = (name: string, body: unknown, headers: Record<string, string> = {}, raw?: string) =>
  modules.get(name)!.POST(
    new Request(`http://127.0.0.1:3000/api/${name}`, {
      method: "POST",
      headers: { host: "127.0.0.1:3000", "content-type": "application/json", ...headers },
      body: raw ?? JSON.stringify(body),
    }),
  );

before(async () => {
  const t = await tempDb();
  process.env.DATABASE_URL = `file:${t.file}`;
  await t.db.$disconnect();
  for (const r of ROUTES) {
    const path = `../../src/app/api/${r.path}/route.ts`;
    modules.set(r.name, (await import(path)) as Handler);
  }
});

for (const r of ROUTES) {
  describe(`POST /api/${r.name}`, () => {
    test("rejects a body that fails its schema with 400", async () => {
      for (const bad of r.bad) assert.equal((await send(r.name, bad)).status, 400, JSON.stringify(bad));
    });
    test("rejects malformed JSON with 400", async () => {
      assert.equal((await send(r.name, null, {}, "{not json")).status, 400);
    });
    test("rejects a non-loopback Host with 403", async () => {
      assert.equal((await send(r.name, r.valid, { host: "evil.example:3000" })).status, 403);
    });
    test("rejects a foreign Origin with 403", async () => {
      assert.equal((await send(r.name, r.valid, { origin: "https://evil.example" })).status, 403);
    });
    test("rejects a non-JSON content type with 415", async () => {
      assert.equal((await send(r.name, r.valid, { "content-type": "text/plain" })).status, 415);
      assert.equal((await send(r.name, r.valid, { "content-type": "application/x-www-form-urlencoded" })).status, 415);
    });
  });
}
