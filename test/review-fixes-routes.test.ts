// Review fixes: the routes answer 400 for a date the server hasn't reached, and shutdown answers the stored time.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { tempDb } from "./db.ts";
import { dayKey, addDays } from "../src/lib/dates.ts";

type Handler = { POST: (req: Request) => Promise<Response> };
const routes = new Map<string, Handler>();
const send = (name: string, body: unknown) =>
  routes.get(name)!.POST(new Request(`http://127.0.0.1:3000/api/${name}`, { method: "POST", headers: { host: "127.0.0.1:3000", "content-type": "application/json" }, body: JSON.stringify(body) }));

before(async () => {
  const t = await tempDb();
  process.env.DATABASE_URL = `file:${t.file}`;
  await t.db.$disconnect();
  for (const name of ["tasks/roll-forward", "shutdown", "shipped-note"]) routes.set(name, (await import(`../src/app/api/${name}/route.ts`)) as Handler);
});

const tomorrow = addDays(dayKey(new Date()), 1);

test("roll-forward, shutdown and the shipped note answer 400 with a plain message for a future date", async () => {
  for (const [name, body] of [["tasks/roll-forward", { date: tomorrow }], ["shutdown", { date: tomorrow }], ["shipped-note", { date: tomorrow, note: "Early" }]] as const) {
    const res = await send(name, body);
    assert.equal(res.status, 400, name);
    assert.match(((await res.json()) as { error: string }).error, /hasn't started/);
  }
});

test("shutdown answers the time the server stored", async () => {
  const today = dayKey(new Date());
  const res = await send("shutdown", { date: today });
  assert.equal(res.status, 200);
  const first = ((await res.json()) as { shutdownAt: string }).shutdownAt;
  assert.ok(!Number.isNaN(Date.parse(first)));
  const again = ((await (await send("shutdown", { date: today })).json()) as { shutdownAt: string }).shutdownAt;
  assert.equal(again, first);
});
