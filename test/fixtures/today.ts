// Invented data for every Today section the accounts will fill in later. Clients, people and emails are made up (.example domains).
import type { TodayView } from "../../src/contracts/views.ts";
import { addDays, localInstant, nextBusinessDay } from "../../src/lib/dates.ts";

type Sections = Pick<TodayView, "priority" | "dossiers" | "tasks" | "pulse" | "shutdown">;

// Days are offsets from `date`, so the page always looks current.
export function todaySections(date: string, refreshedAt: string): Sections {
  const status = { scope: "TODAY" as const, refreshedAt, failures: [] };
  const at = (hhmm: string) => localInstant(date, hhmm);

  const tasks = [
    { id: "t1", title: "Send the Northwind Health discovery summary", due: date, completed: false },
    { id: "t2", title: "Draft the Larkspur sprint demo outline", due: date, completed: false },
    { id: "t3", title: "Update the pilot pricing sheet", due: date, completed: false },
    { id: "t4", title: "Book January planning day", due: date, completed: false },
    { id: "t5", title: "Invoice Larkspur Labs for November", due: date, completed: true },
    { id: "t6", title: "Review intake form copy", due: date, completed: true },
    { id: "t7", title: "Reply to Tomás about the data export", due: date, completed: true },
  ];

  return {
    priority: {
      status,
      data: { forDate: date, text: "Send the Northwind Health discovery summary", acceptedAt: localInstant(addDays(date, -1), "16:40"), draft: null },
    },
    dossiers: { status, data: [] }, // live since slice 3b; see test/fixtures/stub for the smoke meetings
    tasks: { status, data: tasks },
    pulse: {
      status,
      data: {
        week: {
          startsOn: date,
          spentUsd: 0.42,
          capUsd: 1.5,
          byTier: [
            { tier: "BALANCED", usd: 0.31, calls: 6 },
            { tier: "FAST", usd: 0.11, calls: 9 },
          ],
        },
        anthropicToday: { costUsd: 0.06, tokens: 38_000 },
        sessions: { over150k: 1, over200k: 0, largest: { project: "digest", tokens: 172_000 }, byProjectDay: [] },
        commits: [
          { repo: "larkspur-portal", sha: "3f9c2e1", message: "Split export into its own job", url: "https://git.example/larkspur-portal/3f9c2e1", at: at("09:10") },
          { repo: "northwind-intake", sha: "a71b04d", message: "Add pilot scope page", url: "https://git.example/northwind-intake/a71b04d", at: at("09:50") },
        ],
      },
    },
    shutdown: {
      status,
      data: {
        date,
        shippedTasks: tasks.filter((t) => t.completed).map(({ id, title }) => ({ id, title })),
        shippedCommits: [
          { repo: "larkspur-portal", sha: "3f9c2e1", message: "Split export into its own job", url: "https://git.example/larkspur-portal/3f9c2e1", at: at("09:10") },
          { repo: "northwind-intake", sha: "a71b04d", message: "Add pilot scope page", url: "https://git.example/northwind-intake/a71b04d", at: at("09:50") },
        ],
        shippedNote: null,
        unfinishedCount: 4,
        nextBusinessDay: nextBusinessDay(date),
        rolledForwardAt: null,
        shutdownAt: null,
        tomorrow: {
          forDate: nextBusinessDay(date),
          text: null,
          acceptedAt: null,
          draft: {
            text: "Send Northwind the revised SOW with export split out",
            citations: [
              { kind: "task", id: "t1", label: "Send the Northwind Health discovery summary" },
              { kind: "meeting", id: "evt-northwind", label: "Discovery follow-up" },
            ],
          },
        },
      },
    },
  };
}
