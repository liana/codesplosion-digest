// Invented data for every Today section the accounts will fill in later. Clients, people and emails are made up (.example domains).
import type { TodayView } from "../../src/contracts/views.ts";
import { addDays, localInstant, nextBusinessDay } from "../../src/lib/dates.ts";

type Sections = Pick<TodayView, "priority" | "dossiers" | "tasks" | "pulse" | "shutdown">;

// Days are offsets from `date`, so the page always looks current.
export function todaySections(date: string, refreshedAt: string): Sections {
  const status = { scope: "TODAY" as const, refreshedAt, failures: [] };
  const at = (hhmm: string) => localInstant(date, hhmm);
  const ago = (n: number, hhmm = "09:00") => localInstant(addDays(date, -n), hhmm);
  const person = (name: string, domain: string) => ({ name, email: `${name.split(" ")[0].toLowerCase()}@${domain}` });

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
      data: { forDate: date, text: "Send the Northwind Health discovery summary", acceptedAt: ago(1, "16:40"), draft: null },
    },
    dossiers: {
      status,
      data: [
        {
          calendarEventId: "evt-northwind",
          title: "Discovery follow-up",
          startsAt: at("11:00"),
          endsAt: at("11:30"),
          attendees: [
            { ...person("Priya Raman", "northwindhealth.example") },
            { name: "Tomás Ortega", email: "tomas@northwindhealth.example" },
          ],
          threads: [
            { threadId: "th1", subject: "Re: Hosting question", date: ago(2), openingLine: "I'll need to sign off on where patient data lives before we go further.", url: "https://mail.example/thread/th1" },
            { threadId: "th2", subject: "Re: Pilot scope", date: ago(4), openingLine: "Thanks for the outline. We'd rather start with a fixed-price pilot.", url: "https://mail.example/thread/th2" },
            { threadId: "th3", subject: "Discovery call notes + next steps", date: ago(9), openingLine: "Great talking today. Attaching the intake flow diagram we discussed.", url: "https://mail.example/thread/th3" },
          ],
          threadWindowDays: 30,
          company: {
            name: "Northwind Health",
            notionUrl: "https://notion.example/northwind-health",
            stage: "PROSPECT",
            website: { url: "https://northwindhealth.example", description: "Community clinics across New England, with same-week appointments and sliding-scale fees." },
            news: [
              { title: "Northwind Health opens third Worcester clinic", source: "wbjournal.example", url: "https://wbjournal.example/northwind-clinic", publishedAt: ago(5, "08:00") },
              { title: "Regional clinics expand telehealth hours", source: "bostonhealth.example", url: "https://bostonhealth.example/telehealth", publishedAt: ago(13, "08:00") },
            ],
          },
          truncatedPages: [],
          brief: {
            state: "ready",
            statements: [
              { text: "Northwind wants a small fixed-price pilot before committing to the full intake rebuild." },
              { text: "Your revised SOW with the export work split out hasn't gone to them yet." },
              { text: "Tomás signs off on hosting, so expect questions about where patient data lives." },
            ],
          },
        },
        {
          calendarEventId: "evt-larkspur",
          title: "Sprint review",
          startsAt: at("14:00"),
          endsAt: at("15:00"),
          attendees: [person("Dana Whitfield", "larkspurlabs.example")],
          threads: [
            { threadId: "th4", subject: "Re: Sprint 6 demo", date: ago(3), openingLine: "Can we see export on staging before Thursday?", url: "https://mail.example/thread/th4" },
            { threadId: "th5", subject: "Search is live", date: ago(5), openingLine: "Nice work on search. The team noticed one sorting issue.", url: "https://mail.example/thread/th5" },
            { threadId: "th6", subject: "Sprint 6 plan", date: ago(12), openingLine: "Here's the priority list for this sprint.", url: "https://mail.example/thread/th6" },
            { threadId: "th7", subject: "Invoice question", date: ago(15), openingLine: "Quick check on the November hours.", url: "https://mail.example/thread/th7" },
          ],
          threadWindowDays: 30,
          company: {
            name: "Larkspur Labs",
            notionUrl: "https://notion.example/larkspur-labs",
            stage: "CONTRACT",
            website: { url: "https://larkspurlabs.example", description: "Larkspur Labs builds lab-scheduling software for research universities." },
            news: [],
          },
          truncatedPages: [],
          brief: {
            state: "ready",
            statements: [
              { text: "Dana wants to see the export feature on staging before the review." },
              { text: "Sprint 6 closed with the portal search shipped and one bug carried over." },
            ],
          },
        },
      ],
    },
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
