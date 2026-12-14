// Starts the built app on 127.0.0.1 with a throwaway database and fixture context sources, then clicks through Today in Chromium.
// Needs `npm run build` first. Every request to a non-local host is blocked in the browser and stubbed on the server.
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import type { SmokeContext } from "./smoke/context.ts";
import { banner } from "./smoke/banner.ts";
import { dossiers } from "./smoke/dossiers.ts";
import { itinerary } from "./smoke/itinerary.ts";
import { news } from "./smoke/news.ts";
import { pulse } from "./smoke/pulse.ts";
import { tasks } from "./smoke/tasks.ts";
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
// Invented secrets, so the smoke run never reads private/secrets.env. Stubbed hosts accept these values.
const secretsFile = path.join(tmp, "secrets.env");
fs.writeFileSync(secretsFile, fs.readFileSync(path.join(root, "test", "fixtures", "stub", "invented-secrets.env"), "utf8"));
const port = await freePort();
const base = `http://127.0.0.1:${port}`;

const server: ChildProcess = spawn(path.join(root, "node_modules", ".bin", "next"), ["start", "-H", "127.0.0.1", "-p", String(port)], {
  cwd: root,
  env: { ...process.env, DATABASE_URL: `file:${dbFile}`, NODE_OPTIONS: `--import ${path.join(root, "scripts", "smoke-fetch-stub.mjs")}`, DIGEST_SECRETS_FILE: secretsFile },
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

let current = "";
const ok = () => console.log(`  ok  ${current}`);

// Each stream adds its steps in its own module under scripts/smoke/, so no stream edits this runner.
const STEPS = [banner, itinerary, tasks, pulse, news, dossiers];

async function run() {
  await waitForServer();
  const browser = await chromium.launch();
  const open: SmokeContext["open"] = async (time, width = 1280, height = 900) => {
    const context = await browser.newContext({ viewport: { width, height } });
    await context.route("**/*", (route) => {
      const host = new URL(route.request().url()).hostname;
      return host === "127.0.0.1" ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    await page.clock.install({ time });
    await page.goto(base);
    return { page, context };
  };
  const ctx: SmokeContext = { base, root, todayKey, yesterdayKey, at, open, step: (name) => (current = name), ok };
  try {
    for (const steps of STEPS) await steps(ctx);
    ctx.step("screenshots");
    fs.mkdirSync(path.join(root, "test-results"), { recursive: true });
    for (const [name, width, height] of [["desktop", 1280, 900], ["mobile", 390, 844]] as const) {
      const { page, context } = await ctx.open(ctx.at(10, 15), width, height);
      await page.locator("#strip").waitFor();
      await page.getByText("34°").waitFor();
      await page.screenshot({ path: path.join(root, "test-results", `today-${name}.png`), fullPage: true });
      await page.getByRole("button", { name: /Expand/ }).click();
      await page.locator("#banner").waitFor();
      await page.screenshot({ path: path.join(root, "test-results", `today-${name}-banner.png`), fullPage: true });
      await context.close();
    }
    ctx.ok();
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
  console.error(`Smoke failed at "${current}".`);
  console.error(e);
  console.error(serverLog.split("\n").slice(-15).join("\n"));
} finally {
  server.kill();
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
