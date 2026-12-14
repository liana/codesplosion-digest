// Claude Code session sizes from the local logs. Token counts only: each line is parsed, the usage numbers, the
// timestamp and the session ID are kept, and every other field (including all message content) is dropped at once.
// No line content is logged, stored, returned or put in an error.
import { createReadStream } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { PULSE } from "../config/pulse.ts";
import { dayKey, mondayOf } from "../lib/dates.ts";

export type UsageEntry = {
  dedupeKey: string | null; // `${message.id}|${requestId}`; ids only, never content
  sessionId: string;
  project: string;
  day: string; // local "YYYY-MM-DD"
  context: number; // input + cache creation + cache read
  billed: number; // input + cache creation + output; cache reads are left out so repeated context isn't counted every turn
};

export type SessionSummary = {
  over150k: number;
  over200k: number;
  largest: { project: string; tokens: number } | null;
  byProjectDay: { project: string; date: string; tokens: number }[];
};

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0);

// Fallback when a line has no cwd: the last segment of the encoded directory name ("-Users-me-work-digest" is "digest").
export function projectLabel(dirName: string): string {
  const parts = dirName.split("-").filter(Boolean);
  return parts.length ? parts[parts.length - 1] : dirName;
}

// The session's own folder name, from the working-directory path Claude Code records on each line (metadata, not content).
// The encoded directory name can't tell a hyphen from a slash, so "daily-digest" would otherwise read as "digest".
// Only the last path segment is kept; the full path is never returned.
function folderName(cwd: unknown): string | null {
  if (typeof cwd !== "string" || !cwd.startsWith("/")) return null;
  const name = cwd.replace(/\/+$/, "").split("/").pop();
  return name ? name : null;
}

// One log line to the few numbers we keep. null: not an assistant entry with usage (a normal line). "bad": malformed.
// Everything else on the line goes out of scope when this returns.
export function extractUsage(line: string, fallbackSessionId: string, project: string): UsageEntry | "bad" | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    return "bad"; // the parser's message can quote the line, so it is never read
  }
  const entry = parsed as { type?: unknown; timestamp?: unknown; sessionId?: unknown; requestId?: unknown; cwd?: unknown; message?: { id?: unknown; usage?: Record<string, unknown> } } | null;
  const usage = entry?.message?.usage;
  if (!entry || entry.type !== "assistant" || !usage || typeof usage !== "object") return null;
  const at = typeof entry.timestamp === "string" ? new Date(entry.timestamp) : null;
  if (!at || Number.isNaN(at.getTime())) return "bad";
  const input = num(usage.input_tokens);
  const created = num(usage.cache_creation_input_tokens);
  const read = num(usage.cache_read_input_tokens);
  const messageId = typeof entry.message?.id === "string" ? entry.message.id : null;
  const requestId = typeof entry.requestId === "string" ? entry.requestId : null;
  return {
    dedupeKey: messageId || requestId ? `${messageId ?? ""}|${requestId ?? ""}` : null,
    sessionId: typeof entry.sessionId === "string" ? entry.sessionId : fallbackSessionId,
    project: folderName(entry.cwd) ?? project,
    day: dayKey(at),
    context: input + created + read,
    billed: input + created + num(usage.output_tokens),
  };
}

export function summarizeSessions(entries: UsageEntry[], weekStartKey: string): SessionSummary {
  const sessions = new Map<string, { project: string; max: number }>();
  const days = new Map<string, { project: string; date: string; tokens: number }>();
  for (const e of entries) {
    if (e.day < weekStartKey) continue;
    const s = sessions.get(`${e.project}\0${e.sessionId}`);
    if (s) s.max = Math.max(s.max, e.context);
    else sessions.set(`${e.project}\0${e.sessionId}`, { project: e.project, max: e.context });
    const key = `${e.project}\0${e.day}`;
    const d = days.get(key);
    if (d) d.tokens += e.billed;
    else days.set(key, { project: e.project, date: e.day, tokens: e.billed });
  }
  const all = [...sessions.values()];
  const biggest = all.reduce<{ project: string; max: number } | null>((b, s) => (!b || s.max > b.max ? s : b), null);
  return {
    over150k: all.filter((s) => s.max > PULSE.contextThresholds.warn).length,
    over200k: all.filter((s) => s.max > PULSE.contextThresholds.high).length,
    largest: biggest && biggest.max > 0 ? { project: biggest.project, tokens: biggest.max } : null,
    byProjectDay: [...days.values()].sort((a, b) => (a.date === b.date ? a.project.localeCompare(b.project) : b.date.localeCompare(a.date))),
  };
}

const MAX_FILE_BYTES = 50 * 1024 * 1024;
const MAX_LINE_CHARS = 1024 * 1024;

export function expandHome(p: string): string {
  return p === "~" || p.startsWith("~/") ? path.join(os.homedir(), p.slice(1)) : p;
}

// DIGEST_SESSION_LOGS_DIR points the smoke run and tests at fixtures, so they never read real logs.
export const sessionLogsDir = () => process.env.DIGEST_SESSION_LOGS_DIR ?? expandHome(PULSE.sessionLogs.dir);

export async function readSessionLogs(now: Date, dir: string = sessionLogsDir()): Promise<{ summary: SessionSummary; skipped: number }> {
  const weekStart = mondayOf(dayKey(now));
  const weekStartMs = new Date(`${weekStart}T00:00:00`).getTime();
  const entries: UsageEntry[] = [];
  let skipped = 0;
  const projects = await readdir(dir, { withFileTypes: true });
  for (const p of projects) {
    if (!p.isDirectory()) continue;
    const project = projectLabel(p.name);
    const files = await readdir(path.join(dir, p.name), { withFileTypes: true }).catch(() => []);
    for (const d of files) {
      if (!d.name.endsWith(".jsonl") || !d.isFile()) continue; // symlinks and directories are never followed
      const f = d.name;
      const file = path.join(dir, p.name, f);
      try {
        const st = await stat(file);
        if (st.mtimeMs < weekStartMs) continue; // untouched since before this week
        if (st.size > MAX_FILE_BYTES) {
          skipped++;
          continue;
        }
        const seen = new Set<string>();
        const lines = createInterface({ input: createReadStream(file, { encoding: "utf8" }), crlfDelay: Infinity });
        for await (const line of lines) {
          if (!line.trim()) continue;
          if (line.length > MAX_LINE_CHARS) {
            skipped++;
            continue;
          }
          const entry = extractUsage(line, f.replace(/\.jsonl$/, ""), project);
          if (entry === "bad") skipped++; // only a count; malformed lines are never reported further
          else if (entry) {
            // One line is written per content block of a message, each repeating the same usage: count it once.
            if (entry.dedupeKey) {
              if (seen.has(entry.dedupeKey)) continue;
              seen.add(entry.dedupeKey);
            }
            entries.push(entry);
          }
        }
      } catch {
        skipped++; // an unreadable file is counted, never thrown
      }
    }
  }
  return { summary: summarizeSessions(entries, weekStart), skipped };
}
