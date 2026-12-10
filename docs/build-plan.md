# Codesplosion Digest: the consultancy's daily workspace

Approved Dec 10, 2026. Each later decision is dated where it's recorded.

## Context
Codesplosion LLC is Liana's AI product engineering consultancy. Codesplosion Digest is a local, single-user app that runs her day. It opens each morning on personal context, then works through a stack of work modules in the order of the day: meeting dossiers, today's tasks and account pace, and it closes the day with a shutdown card. Two newsletter pages, AI and Healthcare, keep her current.

The app stands alone. It copies patterns from Sproutworks and daily-digest and imports nothing from either at runtime. It follows Liana's phased build process and coding conventions (ai-governance `core-standards/coding-conventions.md`), with KISS as the tiebreaker.

**Accounts and secrets.** Every account is Liana's own: Google (info@codesplosion.com), Notion (the existing integration, scoped to the Codesplosion page only), GitHub (liana) and the Anthropic API. All secrets live in `private/secrets.env`, gitignored and entered through a hidden prompt, never through chat. `private/` also holds the mood export and the session handoff, and Liana copies it between machines by hand. Everything else is pushed to the private repo `liana/codesplosion-digest`. No repo file names her employer or where the app was developed.

## Pages
Top nav: **Today | AI | Healthcare**.

### Today: context banner (always visible, two columns)
- **Left:** weather, quote of the day, horoscope.
- **Right:** today's mood check-in (morning and evening), the mood-over-time graph, and back-fill or edit for any past day.

### Today: accordion work stack (one column, in the order of the day)
Each section shows a compact status line when collapsed.

| Section | Default state | Contents |
|---|---|---|
| Top priority | Expanded | Last night's drafted priority, editable |
| Pre-Meeting Dossiers | Expanded until the day's last meeting ends | Per meeting: the brief, attendees, past email threads with them, the company's website and news, open items from earlier notes |
| Today's Google Tasks | Expanded during work hours | Today's tasks with completion checkboxes |
| Anthropic and GitHub pulse | Collapsed to one summary bar | Anthropic usage and cost, recent GitHub activity |
| Shutdown | Collapsed; auto-expands at 4:30 PM; "Shut down now" any time | What shipped, one-click roll-forward, tomorrow's priority |

**Dossier facts** (all collected by code):
- Attendees from the calendar event.
- Past email threads: a Gmail search on each attendee's address, the last 5 threads by subject, date, opening line and link.
- Company website: from the attendee's email domain, using the homepage's own description. Personal domains (gmail.com and similar) show no company.
- Recent news: a news search on the company name. The source is chosen in the access checks (Google News search feeds are the first candidate).
- Open items: unchecked action items in Notion meeting notes with the same attendees or company, grouped by the note's Subject so Liana scans the group that fits the meeting (decided Dec 10).

**Dossier brief:** a short "what you need to know" summary of 2 to 4 statements drawn only from that meeting's collected facts. See AI below.

**Shutdown:**
- What shipped: today's completed Google Tasks and today's GitHub commits, plus a line Liana can add.
- Roll-forward: one click moves every unfinished task's due date to the next business day.
- Tomorrow's priority: drafted by AI, editable, shown at the top of the next morning's stack.

### AI and Healthcare pages
- **AI:** AI outside healthcare.
- **Healthcare:** healthcare, including healthcare AI and the TechCrunch biotech and health feed.
- Format: the shared Industry/NewsView format (hero card, magazine grid, compact cards with a source-colored rule). Each item shows the feed's own title and summary, or an inbox issue's subject, sender and opening lines, with a link to the original.
- Subscribed newsletters are read from the Gmail inbox by sender. Public sources come from their feeds. Platforms whose terms ban fetching appear as link-only entries.
- Sources: exactly the combined list from daily-digest and Sproutworks, plus Claude product updates (`claude.com/resources/product-updates`, link-only; it has no feed). Add none without Liana's approval. The Market Pulse lane is dropped.

## Data sources

| Source | Access | Feeds |
|---|---|---|
| Google Calendar | OAuth, `calendar.readonly` | Dossiers, accordion timing |
| Gmail | OAuth, `gmail.readonly` | Inbox newsletters, dossier threads |
| Google Tasks | OAuth, `tasks` (the one write: due dates) | Tasks, roll-forward, shipped log |
| Notion | Existing integration, shared only with the Codesplosion page | Meeting Notes database, open items |
| Public feeds and pages | Small fetch helper: one request per source per refresh, timeout, caching headers, clear user agent, LinkedIn blocked | Newsletter pages, company descriptions, news |
| Astrostyle | Feed, Virgo daily text, opening sentences verbatim, credited, Read more link, no fallback | Horoscope |
| Open-Meteo | Browser geolocation, fallback city in config | Weather |
| stoic-quotes.com | Public API, author always shown | Quote |
| Anthropic Admin API | Read-only usage and cost endpoints only | Pulse |
| GitHub | Fine-grained read-only token | Pulse, shipped log |
| daily-digest mood | One-time JSON export to `private/mood-export.json` | Mood history |

## Notion setup
- The existing integration is renamed "Codesplosion Digest" and connected only to the Codesplosion page, so it sees that page and its children and nothing else. A search through it confirms the scope before use.
- A Meeting Notes database under the Codesplosion page (created Dec 10): Meeting (title), Date, Attendees (multi-select of emails), Company (select), Subject (select, one topic per note, since one company can have several), Calendar link.
- A page template with an "Action items" checklist, added by hand (the API can't create templates). Every action item is a checkbox, so unchecked boxes are the open items.

## AI
Two tasks. Both work only from facts the app already collected, and code checks every output before it's shown. Everything else in the app is plain code.

| Task | When | Inputs | Output |
|---|---|---|---|
| Dossier brief | Once per meeting at the morning refresh; rerun when a new email or note arrives | That meeting's collected facts | 2 to 4 statements |
| Tomorrow's priority | At shutdown | Open tasks, tomorrow's meetings, what shipped today | One priority, editable |

How the output is confirmed:
- **Facts first:** dossier facts show with or without the brief. A failed brief shows "Couldn't write the brief" and nothing else changes. A failed priority leaves the field empty to type.
- **Structured output:** Zod-validated; malformed output is rejected.
- **Quote check (brief):** every statement quotes its source email or note verbatim. Code confirms the quote exists in that source and drops any statement that fails. Each statement links to its source.
- **ID check (priority):** the draft cites a real task or meeting ID, and code confirms it exists. Liana edits or accepts it before it's saved.
- **Evals:** invented meeting histories and invented days with known good answers. `npm run eval` scores each model; results go in `DECISIONS.md` before any model or prompt change ships.
- **Limits:** one gateway (`src/lib/ai/`, the only module that imports the SDK), single-shot calls with no tools, a timeout, one retry. Every call is logged with tokens and cost. A weekly cap of **$1.50** refuses calls past it, so dossiers show facts only until it resets. If evals show the cap is too tight for a normal week, Liana sees the numbers before any change.
- **Untrusted input:** email and feed text can carry instructions. The model has no tools, so the worst it can produce is a bad brief, which the quote check catches.

## Configuration (data over code, in `src/config`)
- Work hours: 8:30 AM to 4:30 PM, Monday to Friday. Business days skip weekends only.
- Accordion rules: shutdown time, work hours, dossier collapse after the last meeting.
- News sources: name, lane, access type (feed, inbox sender, link only), URL.
- AI tasks: model, effort, prices, weekly budget.
- Fallback weather city.

## Reuse map
- **From Sproutworks:** CSS tokens and the dawn styling (`src/app/globals.css`, `MorningStrip.tsx`), feed parsing and freshness gate (`src/services/feeds/*`), the Astrostyle reader (`src/services/feeds/horoscope.ts`), the never-fetch host list, the Industry page structure, the AI gateway and budget (`src/lib/ai/`, `src/config/models.ts`), backups and restore, the layering rules and ESLint boundaries, `src/lib/db.ts`.
- **From daily-digest:** `MoodMomentum.tsx` (six-emoji scale, morning and evening, week strip, week narrative), the `MoodEntry` model, the news source list (`src/config/news-sources.ts`).
- The Sproutworks polite fetcher is not reused; its per-host queues and request budgets served hundreds of careers pages. A small fetch helper replaces it (KISS, decided Dec 10).
- Styling uses the Sproutworks CSS tokens in place of Tailwind, a deviation from the conventions approved Dec 10.

## Execution sequence (each step gated on Liana's approval)
0. **Workspace (done Dec 10):** `.gitignore`, the secret check with hook pass-through, `npm run verify`, `CLAUDE.md`, the skills, the lane brief template.
1. **PRD Modules A to D,** locked one at a time in `docs/PRD.md`, each drafted in chat first.
2. **Access checks**, moved ahead of the schema because the schema depends on what these return:
   - Google OAuth app with Liana as a test user: Calendar, Gmail, Tasks scopes.
   - Notion integration renamed, scoped and verified; Meeting Notes database and template created.
   - Anthropic Admin key against the usage and cost endpoints.
   - Each news source's feed, freshness and terms, and which newsletters arrive by mail.
   - The dossier news source; stoic-quotes.com and Astrostyle terms; Open-Meteo.
   - `npm run setup:secrets` (hidden-input prompts) built here so the checks can store keys.
3. **Tech stack and AI guidelines docs.** Next.js App Router, Prisma with SQLite (libsql), Zod, the Sproutworks CSS tokens. Google and Notion over plain REST with a small auth library; each dependency evaluated before install.
4. **Schema, contracts (Zod), AI output schemas, README.**
5. **Slices**, each approved up front and built end to end:
   1. **Shell and context banner:** nav, the accordion shell on invented data, weather, quote, horoscope, mood (import, back-fill, edit, graph). No accounts needed.
   2. **Google sign-in, Tasks and Shutdown:** the smallest end-to-end test of Google sign-in, including the one write. The priority field starts empty to type until the gateway lands in slice 3.
   3. **Dossiers:** Calendar, Gmail threads and Notion facts first, then the AI gateway, budget, brief and its eval set. The shutdown priority draft switches on here.
   4. **Newsletters:** the AI and Healthcare pages.
   5. **Pulse:** Anthropic and GitHub. Shares nothing with slice 4, so the two run in parallel.
   UI follows the frontend design process before component code: token system from Sproutworks, wireframes, critique, approval.

## Development approach
Every slice runs the same loop. The main session plans and integrates; builders, test writers and reviewers work in parallel where the work allows it.

**1. Slice start (main session, Plan Mode).** `/slice-start` reads the slice, then the contracts are written first: Zod types in `src/contracts` and Prisma models, committed on `main`. Contracts are the seam that lets lanes run in parallel without guessing each other's shapes.

**2. Lanes in parallel worktrees.** Each lane has its own branch and worktree (`slice1/data`, `slice1/ui`, `slice1/tests`) and a lane brief. Slices 1 and 2: builders are subagents with worktree isolation, coordinated from the main session. From slice 3: Liana opens a `claude` session in each worktree (decided Dec 10).

| Lane | Owns | Never touches |
|---|---|---|
| Data | `src/services`, `src/lib`, `src/app/api`, `scripts` | components, pages, styles |
| UI | `src/components`, page files, `globals.css`, fixture-backed views | services, routes, schema |
| Tests | Tests written from the contracts and PRD acceptance criteria, without reading the builders' code | production code |
| Contracts | `src/contracts`, `prisma/schema.prisma`, `src/config` | Main session only; a lane that needs a change asks for it |

**3. Gates.** Nothing is done because it compiles.
- Lane gate, in the worktree: `npm run verify` passes, and the builder reviews its own diff against the brief.
- Integration gate, on `main` after a local merge: `npm run verify`, `npm run build`, `npm run smoke`, `npm run smoke:live` from slice 2, and a browser check with screenshots at desktop and mobile width.
- Fresh-eyes review: a reviewer subagent that never saw the build runs `/code-review` against the conventions' Code Review Checklist, plus `/security-review` for anything touching Google, Notion, GitHub, Anthropic or `private/`. Findings are fixed before the slice is shown.
- Slice gate: Liana reviews the running app. Lanes merge locally, with no pull requests; `main` is pushed only after her yes (decided Dec 10).

**4. Sessions and handoffs.** One session per step: plan a slice, integrate it, or fix review findings. `/checkpoint` closes each step (verify, commit, handoff, then `/clear`); `/compact` when context gets heavy mid-step. The handoff lives at `private/session_handoff.md`.

**5. Checkpoint nudges.** One or two lines starting "Checkpoint:" when multi-file work starts, when a lane or slice is ready for its gate, when a slice merges, and when context is heavy.

## Out of scope (v1)
- Follow-up nudges and proposal tracking (dropped Dec 10).
- Unread badges (dropped Dec 10).
- AI picking, ranking or summarizing news. Dossier briefs summarize only Liana's own meeting facts.
- Sending or drafting email.
- Anything that touches LinkedIn.
- Scheduled refreshes; the app refreshes on first open and on demand.
- Multiple users and hosting.

## Verification
- **Unit tests:** mood back-fill and edit, roll-forward across a weekend, accordion default states by time of day, open-item matching from Notion, the quote check, the priority ID check, budget refusal, the secret check.
- **`npm run smoke`, invented data:** both check-ins, editing a past day, the graph, a fixture meeting producing a dossier with an open item and a brief whose statements all pass the quote check, roll-forward moving Friday's task to Monday, early shutdown. Repeatable and safe to keep in the repo.
- **`npm run smoke:live`, Liana's real accounts, from slice 2:** uses `private/`, results never committed, part of each integration gate. Confirms the real Calendar, Gmail, Notion, Anthropic and GitHub return what the code expects. Roll-forward runs against a separate "Codesplosion Digest test" task list, so real tasks never move during testing.
- **`npm run eval`** for both AI tasks.
- **Clean clone:** the README setup works with `private/` copied in.
- **Browser:** keyboard navigation, mobile width, reduced motion.
