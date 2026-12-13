// Loaded into the smoke server with --import. Answers outside hosts from the per-stream fixture modules in
// test/fixtures/stub/ and refuses every other outside host. Each stream adds hosts only in its own module.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const dir = path.join(import.meta.dirname, "..", "test", "fixtures", "stub");
const hosts = {};
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".mjs")).sort()) {
  const mod = await import(pathToFileURL(path.join(dir, file)).href);
  for (const [host, handler] of Object.entries(mod.hosts ?? {})) {
    if (hosts[host]) throw new Error(`Smoke stub: ${host} is answered by two fixture modules`);
    hosts[host] = handler;
  }
}

const real = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  if (url.hostname === "127.0.0.1" || url.hostname === "localhost") return real(input, init);
  const handler = hosts[url.hostname];
  if (handler) return handler(url, init);
  throw new Error(`Smoke run blocks outside host ${url.hostname}`);
};
