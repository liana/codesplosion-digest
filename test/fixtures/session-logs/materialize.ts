// Copies the fixture session logs into `dest`, stamping {{DAY}} and the file times with `day`, and {{OLD}} with a time before this week.
// Tests and the smoke run read the copy, never real logs.
import fs from "node:fs";
import path from "node:path";

export const SENTINEL = "SENTINEL-PRIVATE-TEXT-7731";

export function materializeSessionLogs(dest: string, day: Date): void {
  const src = import.meta.dirname;
  const old = new Date(day.getTime() - 14 * 86_400_000);
  for (const dir of fs.readdirSync(src, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    fs.mkdirSync(path.join(dest, dir.name), { recursive: true });
    for (const f of fs.readdirSync(path.join(src, dir.name))) {
      const text = fs.readFileSync(path.join(src, dir.name, f), "utf8").replaceAll("{{DAY}}", day.toISOString()).replaceAll("{{OLD}}", old.toISOString());
      fs.writeFileSync(path.join(dest, dir.name, f), text);
      fs.utimesSync(path.join(dest, dir.name, f), day, day); // the reader skips files untouched since before this week
    }
  }
}
