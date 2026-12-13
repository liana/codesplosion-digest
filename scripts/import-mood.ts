// Loads private/mood-export.json into the mood table. Morning and evening only; new = old / 2 + 1. Safe to run twice.
import fs from "node:fs";
import path from "node:path";
import { MOOD_IMPORT } from "../src/config/mood.ts";
import { db } from "../src/lib/db.ts";
import { importMood, parseMoodExport } from "../src/services/mood.ts";

const file = path.resolve(process.cwd(), MOOD_IMPORT.file);
if (!fs.existsSync(file)) {
  console.error(`No export at ${MOOD_IMPORT.file}. Copy private/ from the other machine first.`);
  process.exit(1);
}
const rows = parseMoodExport(JSON.parse(fs.readFileSync(file, "utf8")));
const { created, kept } = await importMood(db, rows);
console.log(`Mood import: ${created} days added, ${kept} already there.`);
await db.$disconnect();
