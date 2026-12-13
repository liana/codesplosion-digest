// Starts the built app on 127.0.0.1 with a throwaway database and fixture context sources, then clicks through Today in Chromium.
// Needs `npm run build` first. Every request to a non-local host is blocked in the browser and stubbed on the server.
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { chromium, type Page } from "playwright";
import { migrate } from "../test/db.ts";

const root = path.resolve(import.meta.dirname, "..");
if (!fs.existsSync(path.join(root, ".next", "BUILD_ID"))) {
  console.error("No build found. Run `npm run build` first.");
  process.exit(1);
}

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address() as net.AddressInfo;
      s.close(() => resolve(port));
    });
    s.on("error", reject);
  });

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "digest-smoke-"));
const dbFile = path.join(tmp, "smoke.db");
await migrate(dbFile);
const port = await freePort();
const base = `http://127.0.0.1:${port}`;

const server: ChildProcess = spawn(path.join(root, "node_modules", ".bin", "next"), ["start", "-H", "127.0.0.1", "-p", String(port)], {
  cwd: root,
  env: { ...process.env, DATABASE_URL: `file:${dbFile}`, NODE_OPTIONS: `--import ${path.join(root, "scripts", "smoke-fetch-stub.mjs")}` },
  stdio: ["ignore", "pipe", "pipe"],
});
let serverLog = "";
server.stdout?.on("data", (d) => (serverLog += d));
server.stderr?.on("data", (d) => (serverLog += d));

async function waitForServer() {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(base)).ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`The server never came up.\n${serverLog}`);
}

const today = new Date();
const at = (h: number, m = 0) => new Date(today.getFullYear(), today.getMonth(), today.getDate(), h, m);
const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const todayKey = key(today);
const yesterdayKey = key(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1));

let step = "";
const ok = (name: string) => console.log(`  ok  ${name}`);

async function open(browser: import("playwright").Browser, time: Date, width = 1280, height = 900) {
  const context = await browser.newContext({ viewport: { width, height } });
  await context.route("**/*", (route) => {
    const host = new URL(route.request().url()).hostname;
    return host === "127.0.0.1" ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  await page.clock.install({ time });
  await page.goto(base);
  return { page, context };
}

const cell = (page: Page, date: string) => page.locator(`.cell[data-date="${date}"]`);
const halves = (page: Page, date: string) => cell(page, date).locator("i").evaluateAll((els) => els.map((e) => (e as HTMLElement).style.backgroundColor));

async function run() {
  await waitForServer();
  const browser = await chromium.launch();
  try {
    // 1. Banner, check-ins, edit and clear a past day, heatmap
    let { page, context } = await open(browser, at(8, 0));
    step = "banner opens with weather, quote and horoscope";
    await page.locator("#banner").waitFor();
    await page.getByText("34°").waitFor();
    await page.getByText("Snow", { exact: true }).waitFor();
    await page.getByText("set city").waitFor();
    await page.getByText("Invented smoke quote about steady work.").waitFor();
    await page.getByText("Invented smoke-test reading, Virgo.").waitFor();
    ok(step);

    step = "morning check-in collapses the banner";
    await page.locator('[data-slot="morning"]').getByRole("button", { name: "Good" }).click();
    await page.locator("#strip").waitFor();
    assert.match((await page.locator("#strip").textContent()) ?? "", /Morning\s*😊/);
    ok(step);

    step = "expand, evening check-in, and the heatmap updates";
    await page.getByRole("button", { name: /Expand/ }).click();
    await page.locator("#banner").waitFor();
    await page.locator('[data-slot="evening"]').getByRole("button", { name: "Okay" }).click();
    await page.locator("#strip").waitFor();
    await page.getByRole("button", { name: /Expand/ }).click();
    assert.deepEqual(await halves(page, todayKey), ["rgb(141, 181, 150)", "rgb(220, 229, 214)"]);
    ok(step);

    step = "edit a past day, then clear it";
    await cell(page, yesterdayKey).click();
    await page.getByText(/^Editing /).waitFor();
    await page.locator('[data-slot="morning"]').getByRole("button", { name: "Rough" }).click();
    await page.waitForFunction((d) => (document.querySelector(`.cell[data-date="${d}"] i`) as HTMLElement)?.style.backgroundColor === "rgb(240, 217, 181)", yesterdayKey);
    await page.locator('[data-slot="morning"]').getByRole("button", { name: "Rough" }).click(); // same emoji again clears
    await page.waitForFunction((d) => (document.querySelector(`.cell[data-date="${d}"] i`) as HTMLElement)?.style.backgroundColor === "transparent", yesterdayKey);
    await page.getByRole("button", { name: "Back to today" }).click();
    assert.equal(await page.getByText(/^Editing /).count(), 0);
    ok(step);

    step = "check-ins survive a reload";
    await page.reload();
    await page.locator("#strip").waitFor(); // both check-ins recorded, so the banner starts collapsed
    await page.getByRole("button", { name: /Expand/ }).click();
    await cell(page, todayKey).waitFor();
    assert.deepEqual(await halves(page, todayKey), ["rgb(141, 181, 150)", "rgb(220, 229, 214)"]);
    ok(step);

    step = "screenshots";
    fs.mkdirSync(path.join(root, "test-results"), { recursive: true });
    await context.close();
    for (const [name, width, height] of [["desktop", 1280, 900], ["mobile", 390, 844]] as const) {
      ({ page, context } = await open(browser, at(10, 15), width, height));
      await page.locator("#strip").waitFor();
      await page.getByText("34°").waitFor();
      await page.screenshot({ path: path.join(root, "test-results", `today-${name}.png`), fullPage: true });
      await page.getByRole("button", { name: /Expand/ }).click();
      await page.locator("#banner").waitFor();
      await page.screenshot({ path: path.join(root, "test-results", `today-${name}-banner.png`), fullPage: true });
      await context.close();
    }
    ok(step);

    // 2. A dossier collapses when its meeting ends; shutdown opens at 16:30
    ({ page, context } = await open(browser, at(10, 15)));
    step = "dossiers are open before their meetings end";
    const northwind = page.locator('details[data-dossier="evt-northwind"]');
    await northwind.waitFor();
    assert.equal(await northwind.evaluate((e) => (e as HTMLDetailsElement).open), true);
    assert.equal(await page.locator('details[data-dossier="evt-larkspur"]').evaluate((e) => (e as HTMLDetailsElement).open), true);
    ok(step);

    step = "a dossier collapses when its meeting ends";
    await page.clock.runFor(76 * 60_000); // 11:31
    await page.waitForFunction(() => !(document.querySelector('details[data-dossier="evt-northwind"]') as HTMLDetailsElement).open);
    assert.equal(await page.locator('details[data-dossier="evt-larkspur"]').evaluate((e) => (e as HTMLDetailsElement).open), true);
    ok(step);

    step = "shutdown opens at 4:30";
    assert.equal(await page.getByText("What shipped today").count(), 0);
    await page.clock.runFor((16 * 60 + 31 - (11 * 60 + 31)) * 60_000);
    await page.getByText("What shipped today").waitFor();
    ok(step);
    await context.close();
  } finally {
    await browser.close();
  }
}

let failed = false;
try {
  await run();
  console.log("Smoke passed.");
} catch (e) {
  failed = true;
  console.error(`Smoke failed at "${step}".`);
  console.error(e);
  console.error(serverLog.split("\n").slice(-15).join("\n"));
} finally {
  server.kill();
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
