// A throwaway SQLite database with every migration applied, for tests and the smoke run.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { makeDb } from "../src/lib/make-db.ts"; // never src/lib/db.ts: importing it opens the app database

export async function migrate(file: string): Promise<void> {
  const client = createClient({ url: `file:${file}` });
  const root = path.join(import.meta.dirname, "..", "prisma", "migrations");
  for (const dir of fs.readdirSync(root).sort()) {
    const sql = path.join(root, dir, "migration.sql");
    if (fs.existsSync(sql)) await client.executeMultiple(fs.readFileSync(sql, "utf8"));
  }
  client.close();
}

export async function tempDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "digest-test-"));
  const file = path.join(dir, "test.db");
  await migrate(file);
  const db = makeDb(`file:${file}`);
  return { db, file, cleanup: async () => { await db.$disconnect(); fs.rmSync(dir, { recursive: true, force: true }); } };
}
