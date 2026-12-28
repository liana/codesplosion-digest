// Shapes the services return and the pages render. Components receive these as props.
import { z } from "zod";
import { DateKey, Instant, MoodValue, NewsAccess, NewsLane, AiTier, RefreshScope } from "./shared.ts";
import { PriorityCitation } from "./ai.ts";

// ── Every section ──────────────────────────────────────────

export const SourceFailure = z.object({ source: z.string(), message: z.string() });

export const SectionStatus = z.object({
  scope: RefreshScope,
  refreshedAt: Instant.nullable(),
  failures: z.array(SourceFailure), // each named in a plain message, never silently empty
});
export type SectionStatus = z.infer<typeof SectionStatus>;

// ── Context banner ─────────────────────────────────────────

export const Weather = z.object({
  place: z.string(),
  usedFallbackCity: z.boolean(),
  unit: z.enum(["F", "C"]),
  now: z.number(),
  high: z.number(),
  low: z.number(),
  condition: z.string(), // plain words from the weather code
});

export const Quote = z.object({ text: z.string(), author: z.string() });

export const Horoscope = z.object({
  sign: z.literal("Virgo"),
  text: z.string(), // opening sentences, verbatim
  url: z.url(), // Read more
  credit: z.literal("Astrostyle"),
});

export const MoodDay = z.object({
  date: DateKey,
  morning: MoodValue.nullable(),
  evening: MoodValue.nullable(),
  score: z.number().min(1).max(6).nullable(), // computed: average of the two, or whichever exists
});
export type MoodDay = z.infer<typeof MoodDay>;

export const Banner = z.object({
  weather: Weather.nullable(),
  quote: Quote.nullable(),
  horoscope: Horoscope.nullable(),
  today: MoodDay,
  history: z.array(MoodDay), // oldest first, recorded days only
  defaultExpanded: z.boolean(), // open until the morning check-in, then collapsed; reopens at shutdown time
  status: SectionStatus,
});

// ── Top priority ───────────────────────────────────────────

export const CitationView = PriorityCitation.extend({ label: z.string() }); // the task or meeting title

export const PriorityView = z.object({
  forDate: DateKey,
  text: z.string().nullable(), // accepted or typed
  acceptedAt: Instant.nullable(),
  draft: z.object({ text: z.string(), citations: z.array(CitationView).min(1) }).nullable(),
});

// ── Dossiers ───────────────────────────────────────────────

export const Attendee = z.object({ name: z.string().nullable(), email: z.email() });

export const EmailThread = z.object({
  threadId: z.string(),
  subject: z.string(),
  date: Instant,
  openingLine: z.string(),
  url: z.url(),
});

// Company news: one news search feed on the company name (decided Dec 13).
export const CompanyNewsItem = z.object({
  title: z.string(),
  source: z.string(),
  url: z.url(),
  publishedAt: Instant,
});

export const Company = z.object({
  name: z.string(), // the Notion company page title
  notionUrl: z.url(),
  stage: z.enum(["PROSPECT", "CONTRACT"]),
  website: z.object({ url: z.url(), description: z.string().nullable() }).nullable(),
  news: z.array(CompanyNewsItem),
});

// Shown as one plain paragraph. Every statement passed the quote check; quotes are not displayed (decided Dec 13).
export const BriefStatementView = z.object({ text: z.string() });

export const BriefView = z.discriminatedUnion("state", [
  z.object({ state: z.literal("pending") }),
  z.object({ state: z.literal("ready"), statements: z.array(BriefStatementView).min(1).max(4) }),
  z.object({ state: z.literal("failed"), message: z.literal("Couldn't write the brief.") }),
  // No subject pages or email threads to draw from, so no AI call is made.
  z.object({ state: z.literal("empty"), message: z.literal("No notes or email to brief from yet.") }),
  z.object({ state: z.literal("budget"), message: z.literal("Weekly AI budget reached. Briefs return Monday.") }),
]);
export type BriefView = z.infer<typeof BriefView>;

export const Dossier = z.object({
  calendarEventId: z.string(),
  title: z.string(),
  startsAt: Instant,
  endsAt: Instant,
  attendees: z.array(Attendee).min(1), // other attendees only; solo entries never get a dossier
  threads: z.array(EmailThread).max(5),
  threadWindowDays: z.union([z.literal(30), z.literal(90), z.literal(365)]).nullable(), // null: none found
  company: Company.nullable(), // null: personal domain or no match
  brief: BriefView,
  // Subject pages the brief read only the start of (Notion text past the read limit). Shown, never dropped silently.
  truncatedPages: z.array(z.object({ title: z.string(), url: z.url() })),
});
export type Dossier = z.infer<typeof Dossier>;

// ── Today's tasks ──────────────────────────────────────────
// Every unfinished task that is undated or due today or earlier (decided Dec 13; undated tasks added the same day, because the
// user rarely dates tasks). Completed tasks are left out (decided Dec 28): `completed` turns true only in the browser, so Undo works. `due` keeps the task's own date, so an overdue one shows as overdue; null is undated.

export const Task = z.object({
  id: z.string(),
  title: z.string(),
  due: DateKey.nullable(),
  completed: z.boolean(),
});
export type Task = z.infer<typeof Task>;

// ── Shutdown ───────────────────────────────────────────────

export const Commit = z.object({
  repo: z.string(),
  sha: z.string(),
  message: z.string(), // first line
  url: z.url(),
  at: Instant,
});

export const ShutdownView = z.object({
  date: DateKey,
  shippedTasks: z.array(Task.pick({ id: true, title: true })),
  shippedCommits: z.array(Commit),
  shippedNote: z.string().nullable(),
  unfinishedCount: z.number().int().min(0),
  nextBusinessDay: DateKey, // where roll-forward moves them
  rolledForwardAt: Instant.nullable(),
  shutdownAt: Instant.nullable(),
  tomorrow: PriorityView,
});

// ── Pulse ──────────────────────────────────────────────────

export const PulseView = z.object({
  week: z.object({
    startsOn: DateKey, // the Monday the budget reset
    spentUsd: z.number().min(0),
    capUsd: z.number().positive(),
    byTier: z.array(z.object({ tier: AiTier, usd: z.number().min(0), calls: z.number().int().min(0) })),
  }),
  anthropicToday: z.object({ costUsd: z.number().min(0), tokens: z.number().int().min(0) }).nullable(),
  sessions: z.object({
    over150k: z.number().int().min(0),
    over200k: z.number().int().min(0),
    largest: z.object({ project: z.string(), tokens: z.number().int() }).nullable(),
    byProjectDay: z.array(z.object({ project: z.string(), date: DateKey, tokens: z.number().int().min(0) })),
  }),
  commits: z.array(Commit),
});

// ── Today page ─────────────────────────────────────────────

// Dossier open/past states and the shutdown opening derive from times on the client clock, so no flags here.
const section = <T extends z.ZodType>(data: T) => z.object({ data, status: SectionStatus });

export const TodayView = z.object({
  date: DateKey,
  banner: Banner,
  priority: section(PriorityView),
  dossiers: section(z.array(Dossier)),
  tasks: section(z.array(Task)),
  pulse: section(PulseView.nullable()),
  shutdown: section(ShutdownView),
});
export type TodayView = z.infer<typeof TodayView>;

// ── Newsletter pages ───────────────────────────────────────

export const NewsItem = z.object({
  id: z.string(),
  sourceId: z.string(),
  sourceName: z.string(),
  access: NewsAccess,
  title: z.string(),
  summary: z.string(),
  sender: z.string().nullable(),
  url: z.url(),
  publishedAt: Instant,
});
export type NewsItem = z.infer<typeof NewsItem>;

export const NewsPage = z.object({
  lane: NewsLane,
  items: z.array(NewsItem), // newest first
  staleSources: z.array(z.object({ sourceId: z.string(), name: z.string(), lastPublishedAt: Instant.nullable() })),
  status: SectionStatus,
});
