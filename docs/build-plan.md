# Codesplosion Digest: the consultancy's daily workspace

Approved Dec 10, 2026. Each later decision is dated where it's recorded.

## Context
Codesplosion LLC is an AI product engineering consultancy. Codesplosion Digest is a local, single-user app that runs the user's day. It opens each morning on personal context, then works through a stack of work modules in the order of the day: meeting dossiers, today's tasks and account pace, and it closes the day with a shutdown card. Three newsletter pages, AI, Healthcare and Home & Design, keep them current.

The app stands alone. It copies patterns from Sproutworks and daily-digest and imports nothing from either at runtime. It follows the user's phased build process and coding conventions (ai-governance `core-standards/coding-conventions.md`), with KISS as the tiebreaker.

**Accounts and secrets.** Every account is the user's own: Google (two accounts on one OAuth client: the work account grants Calendar and Tasks; the personal Gmail account grants Calendar read and Gmail read, and the app reads only its 0.Codesplosion label and the sub-labels under it, plus the Newsletters/AI News, Newsletters/Healthcare News and Newsletters/Healthcare News/OOP labels), Notion (the "Codesplosion" connection, read-only and scoped to the Codesplosion page), GitHub and the Anthropic API. All secrets live in `private/secrets.env`, gitignored and entered through a hidden prompt, never through chat. `private/` also holds the company-domain overrides, the mood export and the session handoff. `npm run pack:private` bundles it into one archive that the user moves between machines by hand. Everything else is pushed to GitHub. No repo file gives the user's name, email address or employer, or where the app was developed; the two AI prompts still use the user's first name.

## Pages
Top nav: **Today | AI | Healthcare | Home & Design**.

### Today: context banner (always visible, two columns)
- **Left:** weather, quote of the day, horoscope.
- **Right:** today's mood check-in (morning and evening), the mood-over-time graph, and back-fill or edit for any past day.

### Today: a day itinerary in two columns (decided Dec 13, replacing the accordion stack)
The design was worked through in mockups and locked Dec 13; the lane briefs carry the final mockup.

- **Context banner:** collapses to a one-line strip. A page opened before the morning check-in, or after 4:30 PM before the evening one, shows it open. While the page is open, only the user collapses it: a check-in never does. It opens on its own at 4:30 PM for the evening check-in (decided Dec 13).
- **Main rail:** the things with a clock time, in order. Each meeting's dossier sits at its start time and Shutdown at 4:30 PM, with a "now" line that moves once a minute.
- **All-day column:** Top priority (last night's choice, editable), Today's Google Tasks with completion checkboxes, and Pulse as one compact card (Anthropic usage and cost, Claude Code context use, recent GitHub activity). On narrow screens it stacks above the rail.

| Item | State | Contents |
|---|---|---|
| Dossier | Every dossier is open on load or refresh. Each one collapses to a one-line summary when its meeting ends, and any of them can be opened or collapsed by hand | Title, company, stage, a "Notes in Notion" link to the company page, attendees, the brief as a plain summary, email threads (each opens in Gmail), the company's website description and news (each opens at its publisher) |
| Shutdown | One line until 4:30 PM, then open; "Shut down now" any time | What shipped, tomorrow's priority |

**Dossier facts** (all collected by code):
- Attendees from the calendar event.
- Past email threads: a Gmail search on each attendee's address, the last 5 threads by subject, date, opening line and link. The search covers the last 30 days by default; with nothing found, it widens to 90 days, then 365, and stops at the first window with threads (decided Dec 11).
- Company: matched from the attendees' email domain to a company page title in Notion; exceptions live in `private/company-domains.json` (`"domain": "Company page title"`), edited by hand or through Claude Code, with no UI. Personal domains (gmail.com and similar) match no company.
- Company website: the homepage's own description.
- Recent news: one news search feed on the company name (Google News search feeds, decided Dec 13). A company with no news shows none.
- Stage: **Prospect** or **Contract**, from the company page's parent in Notion.
- Notes: the company's subject pages feed the brief only. Open items are no longer listed, because the user's follow-ups already live in Google Tasks (decided Dec 13).

**Dossier brief:** a short "what you need to know" summary of 2 to 4 statements drawn only from that meeting's collected facts, shown as one plain paragraph. Every statement still passes the quote check, but quotes and source links are not displayed (decided Dec 13). See AI below.

**Shutdown:**
- What shipped: a short summary the user writes (280 characters). Completed tasks and commits are not listed (decided Dec 28); they are still read, to draft tomorrow's priority.
- Roll-forward: removed from the page (decided Dec 28). Undated tasks stay on the list, and an unfinished dated task shows as overdue the next day. The service and route remain, unused.
- Tomorrow's priority: drafted by AI, editable in place, and saved only in the app's database for the next business day. It shows at the top of the next morning's all-day column.

### Newsletter pages
- **AI:** AI outside healthcare.
- **Healthcare:** healthcare, including healthcare AI and the TechCrunch biotech and health feed.
- **Home & Design (added Dec 10):** interior design business operations, spatial and AI visualization tech, and trade procurement and e-commerce.
- Format: the shared Industry/NewsView format (hero card, magazine grid, compact cards with a source-colored rule). Each item shows the feed's own title and summary, or an inbox issue's subject, sender and opening lines, with a link to the original. A podcast episode shows its title and summary and links to the episode.
- Every source is either a feed or a newsletter in the Gmail inbox. A source with neither is dropped; the app shows no link-only entries (decided Dec 10). Dropped sources can be added back later with the user's approval.
- Sources: the combined list from daily-digest and Sproutworks, narrowed by the access checks on Dec 10. Add none without the user's approval. The Market Pulse lane is dropped.
- **AI sources:** the newsletters under the Newsletters/AI News Gmail label (confirmed Dec 11: Superhuman, Superintelligence, The Rundown AI, Slow AI, Nate's Substack, AI Adopters Club, AI Tinkerers, DeepLearning.AI). These blogs don't arrive under the label and keep their feeds:
  - Simon Willison: `https://simonwillison.net/atom/everything/`
  - Zapier: `https://zapier.com/blog/feeds/latest/` (AI stories only)
  - Claude Blog: `https://claude.com/blog/rss.xml`
  - Paul Duvall: `https://www.paulmduvall.com/feed`
  - Martin Fowler: `https://martinfowler.com/feed.atom` (added Dec 29; the whole site, including Birgitta Böckeler's articles)
  - Hamel Husain: `https://hamel.dev/index.xml` (added Dec 29)
- **Healthcare sources:** the newsletters under the Newsletters/Healthcare News and Newsletters/Healthcare News/OOP Gmail labels (added Dec 11), plus these feeds. A newsletter that has a feed is read from the feed only, so it never appears twice; Health Tech Nerds arrives both ways.
  - STAT Health Tech: `https://www.statnews.com/category/health-tech/feed/`
  - TechCrunch Biotech & Health: `https://techcrunch.com/category/biotech-health/feed/`
  - Health Tech Nerds: `https://rss.beehiiv.com/feeds/oGv2IhXu3d.xml`
- **Home & Design sources** (decided Dec 10), each read from its own feed:
  - Interior Design Business Brief: `https://idbrief.substack.com/feed` (the Substack JSON endpoint duplicates it and is not used)
  - Business of Home Podcast: `https://feeds.simplecast.com/FMUd4fE9`
  - Studio Designer Blog: `https://www.studiodesigner.com/blog/feed/`
  - Houzz Blog: `https://feeds.feedburner.com/houzz`
  - Design Milk: `https://design-milk.com/feed/`
  - ArchDaily: `https://www.archdaily.com/feed`
  - AEC Business: `https://aec-business.com/feed/`
- **Dropped Dec 10** (no feed the app can read): Business of Home articles (feed returns 404), Interior Design Magazine News and Innovation (section feeds return 404, the site feed is empty), DesignFiles Blog (the blog returns 404), Fierce Healthcare (refuses the app's user agent with 403), MobiHealthNews, The Rundown AI, Superintelligent, Superhuman AI, The Batch, The Neuron, and Claude product updates. Any of these that arrive under the Gmail label come back as inbox sources.
- Rejected Dec 10: rss2json, a third-party proxy that duplicates the app's own feed parsing, and Exa, a paid semantic search API that would have AI pick the news.

## Data sources

| Source | Access | Feeds |
|---|---|---|
| Google Calendar | OAuth, `calendar.readonly`, both accounts | Dossiers, itinerary timing |
| Gmail | OAuth, `gmail.readonly`, personal account, four labels only | Inbox newsletters, dossier threads (0.Codesplosion and its sub-labels) |
| Google Tasks | OAuth, `tasks` (three writes: completing a task, unchecking a completed task, and moving due dates; unchecking added Dec 13 at the user's request) | Tasks, roll-forward, shipped log |
| Notion | "Codesplosion" connection, read-only, shared only with the Codesplosion page | Companies, stage, subject pages for the brief |
| Public feeds and pages | Small fetch helper: one request per source per refresh, timeout, caching headers, clear user agent, LinkedIn blocked | Newsletter pages, company descriptions, news |
| Astrostyle | Feed, Virgo daily text, opening sentences verbatim, credited, Read more link, no fallback | Horoscope |
| Open-Meteo | Browser geolocation, fallback city in config | Weather |
| onestoicquote.com (replaced stoic-quotes.com, down Dec 13) | Public API, author always shown | Quote |
| Anthropic Admin API | Read-only usage and cost endpoints only | Pulse |
| GitHub | Fine-grained read-only token | Pulse, shipped log |
| Claude Code session logs | Local files on the machine running Claude Code (`~/.claude/projects/*/*.jsonl`); token counts only, never message content | Pulse |
| daily-digest mood | One-time JSON export to `private/mood-export.json` | Mood history |

## Notion structure (decided Dec 10)
The app reads the user's existing page tree and never writes to Notion. The connection needs only **Read content**.
```
Codesplosion
├── Prospects
│   └── {Company}            ← company page; stage = Prospect
│       └── {Subject}        ← subject pages (topics or people), notes inside
└── Contracts
    └── {Company}            ← moved here at contracting; stage = Contract
```
- Companies are the pages directly under Prospects or Contracts. Everything else under Codesplosion is ignored.
- Subject pages are the pages under a company. Their text feeds the dossier brief.
- The connection "Codesplosion" was created Dec 10 in the user's workspace and verified to see only the Codesplosion page. The test Meeting Notes database was deleted.

## AI
Two tasks. Both work only from facts the app already collected, and code checks every output before it's shown. Everything else in the app is plain code.

| Task | When | Inputs | Output |
|---|---|---|---|
| Dossier brief | Once per meeting at the morning refresh; rerun when a new email or note arrives | That meeting's collected facts: the company's subject pages edited in the last 60 days and the last 5 email threads | 2 to 4 statements |
| Tomorrow's priority | At shutdown | Open tasks due by the next business day (so tasks rolled forward today count; decided Dec 15), tomorrow's meetings, what shipped today | One priority, editable |

How the output is confirmed:
- **Facts first:** dossier facts show with or without the brief. A failed brief shows "Couldn't write the brief" and nothing else changes. A failed priority leaves the field empty to type.
- **Structured output:** Zod-validated; malformed output is rejected.
- **Quote check (brief):** every statement quotes its source email or subject page verbatim. Code confirms the quote exists in that source and drops any statement that fails. Each statement links to its source.
- **ID check (priority):** the draft cites a real task or meeting ID, and code confirms it exists. The user edits or accepts it before it's saved.
- **Evals:** invented meeting histories and invented days with known good answers. `npm run eval` scores each model; results go in `DECISIONS.md` before any model or prompt change ships.
- **Limits:** one gateway (`src/lib/ai/`, the only module that imports the SDK, enforced by a lint rule), single-shot calls with no tools, a timeout, one retry. Every call is logged with tokens and cost. A weekly cap of **$1.50** refuses calls past it, so dossiers show facts only until it resets at midnight Monday local time (decided Dec 13). Evals measure cost per brief, since subject pages can run long; if the cap is too tight for a normal week, the user sees the numbers before any change.
- **No refusal fallback (decided Dec 13):** a refused brief costs only the summary, and the facts stay on screen.
- **Eval bar (decided Dec 13):** a task moves from `fast` to `balanced` only when `fast` misses the bar: at least 3 in 4 brief statements surviving the quote check, every priority passing the ID check, and agreement with the expected answers. Details in `docs/ai-guidelines.md`.
- **Untrusted input:** email and feed text can carry instructions. The model has no tools, so the worst it can produce is a bad brief, which the quote check catches.

### Model tiers (decided Dec 10)
Models change often, so nothing in the app names a model except one tier map.
- **Tiers:** `fast` (smallest, cheapest), `balanced` (mid), `deep` (most capable, most expensive).
- **One tier map** in `src/config/models.ts` is the only place model IDs and prices appear. When a new model ships, that file changes and nothing else.
- **Tasks name a tier, never a model.** Each registered task declares its tier; the gateway resolves the tier through the map at call time.
- **App tasks may use only `fast` or `balanced`.** A test fails if any app task is set to `deep`.
- **Evals choose the tier.** Each task starts on `fast` and moves up only when `fast` fails the eval (quote or ID checks, or quality below the bar). The result and its date go in `DECISIONS.md`.
- **New model or price change:** update the tier map, rerun `npm run eval`, record the result, then ship. A cheaper model that passes replaces the current one.
- **Visible spend:** every call is logged with task, tier, model and cost. The Pulse card shows spend by tier, and the weekly cap refuses calls past it.

## Configuration (data over code, in `src/config`)
- Work hours: 8:30 AM to 4:30 PM, Monday to Friday. Business days skip weekends only.
- Today rules: shutdown time, work hours, the banner collapse rule, the clock tick.
- News sources: name, lane (AI, Healthcare, Home & Design), access type (feed or inbox label), URL.
- AI tasks: each task's tier; the tier map (model IDs and prices); the weekly budget.
- Fallback weather city.
- Notion read limits: subject pages edited in the last 60 days, 5 email threads per brief.
- Context thresholds for the Pulse card: 150K and 200K, matching the Claude Code context guard.

## Reuse map
- **From Sproutworks:** CSS tokens and the dawn styling (`src/app/globals.css`, `MorningStrip.tsx`), feed parsing and freshness gate (`src/services/feeds/*`), the Astrostyle reader (`src/services/feeds/horoscope.ts`), the never-fetch host list, the Industry page structure, the AI gateway and budget (`src/lib/ai/`, `src/config/models.ts`), backups and restore, the layering rules and ESLint boundaries, `src/lib/db.ts`.
- **From daily-digest:** `MoodMomentum.tsx` (six-emoji scale, morning and evening, week strip, week narrative), the `MoodEntry` model, the news source list (`src/config/news-sources.ts`).
- The Sproutworks polite fetcher is not reused; its per-host queues and request budgets served hundreds of careers pages. A small fetch helper replaces it (KISS, decided Dec 10).
- Styling uses the Sproutworks CSS tokens in place of Tailwind, a deviation from the conventions approved Dec 10.

## Execution sequence (each step gated on the user's approval)
0. **Workspace (done Dec 10):** `.gitignore`, the secret check with hook pass-through, `npm run verify`, `CLAUDE.md`, the skills, the lane brief template.
1. **PRD Modules A to D,** locked one at a time in `docs/PRD.md`, each drafted in chat first.
2. **Access checks**, moved ahead of the schema because the schema depends on what these return:
   - Google OAuth app with the user as a test user: Calendar, Gmail, Tasks scopes.
   - Notion: done Dec 10 (connection created, scoped, verified; page tree read). Remaining: switch the connection to Read content only.
   - Anthropic Admin key against the usage and cost endpoints.
   - Each news source's feed, freshness and terms, and which newsletters arrive by mail. For Home & Design, the Houzz and podcast feeds are checked first.
   - The dossier news source; stoic-quotes.com and Astrostyle terms; Open-Meteo.
   - `npm run setup:secrets` (hidden-input prompts) built here so the checks can store keys.
3. **Tech stack and AI guidelines docs.** Next.js App Router, Prisma with SQLite (libsql), Zod, the Sproutworks CSS tokens. Google and Notion over plain REST with a small auth library; each dependency evaluated before install.
4. **Schema, contracts (Zod), AI output schemas, README (done Dec 13):** `prisma/schema.prisma`, `src/contracts/`, `README.md`.
5. **Slices**, each approved up front and built end to end. After slice 1 they run in two waves (decided Dec 13): the contracts already cover every slice, and only part of the work waits on Google.
   1. **Shell and context banner (done Dec 13):** nav, the itinerary on invented data, weather, quote, horoscope, mood (import, back-fill, edit, graph). No accounts needed.
   2. **Google Tasks and Shutdown (wave 1):** the smallest end-to-end test of the Google tokens, including both writes. The app reads the refresh tokens that `npm run check:google` saves and serves no sign-in route; a missing or revoked token shows the command to run (decided Dec 13). Tasks come from every list in the work account titled with a month and year, such as "January 2027"; other lists are ignored (decided Dec 28). Today shows every unfinished task that is undated or due today or earlier, with dated tasks first. Tasks completed today leave the card and are not listed elsewhere (decided Dec 28). Roll-forward moves only the dated ones due on or before today, since an undated task has no date to move (decided Dec 13; undated tasks added the same day because the user rarely dates tasks). The priority field starts empty to type until 3b.
   3. **Dossiers,** split in two:
      - **3a (wave 1):** the AI gateway, budget, both prompts and their eval sets on invented fixtures, and the Notion reads (companies, stage, subject pages, domain matching). Nothing new on screen.
      - **3b (wave 2, after slice 2):** dossiers wired to Calendar and Gmail threads, the brief live, and the shutdown priority draft.
   4. **Newsletters,** split in two:
      - **4a (wave 1):** the AI, Healthcare and Home & Design pages from public feeds.
      - **4b (wave 2, after slice 2):** the inbox newsletters from the Gmail labels.
   5. **Pulse (wave 1):** Anthropic usage and cost, Claude Code context use (sessions past 150K and 200K this week, the largest, tokens by project and day, beside Anthropic spend), and GitHub commits, which Shutdown also shows.

   Before a wave's worktrees exist, the main session commits the contracts, config and seams on `main`: stub modules with their final signatures, a refresh dispatch map, split side-column cards, one style file per stream and every dependency installed. Each stream then fills in only the files it owns. Streams merge in the order they finish, except that slice 2 merges as soon as its gate passes because wave 2 waits on it. Each merge passes its own integration gate, and the streams still open rebase onto the new `main`.
   Packaging: `npm run pack:private` is built in slice 1, and the README lists the Claude Code setup to copy (context guard hook, status line, their settings entries).
   UI follows the frontend design process before component code: token system from Sproutworks, wireframes, critique, approval.

## Development approach
Every slice runs the same loop. The main session plans and integrates; builders, test writers and reviewers work in parallel where the work allows it.

**1. Slice start (main session, Plan Mode).** `/slice-start` reads the slice, then the contracts are written first: Zod types in `src/contracts` and Prisma models, committed on `main`. Contracts are the seam that lets lanes run in parallel without guessing each other's shapes.

**2. Lanes in worktrees.** Each lane has its own branch and worktree and a lane brief. Slice 1 runs one builder lane (`slice1/build`) owning data and UI, since it touches no accounts. Slice 2 adds a separate tests lane (`slice2/build`, `slice2/tests`) because it writes to Google Tasks. Slice 1: the builder was a subagent with worktree isolation, coordinated from the main session. From wave 1: one builder lane per stream (slice 2 adds its tests lane), each run by the main session as a background subagent in its worktree, with its brief as the prompt. The user reviews each slice at its gate rather than steering the lanes (decided Dec 10; lanes reduced Dec 11 to cut overhead; waves Dec 13; subagents in place of separate sessions Dec 13, for speed). A lane never edits a shared seam (`src/services/today.ts`, `src/services/refreshers.ts`, `package.json`, `globals.css`, `layout.tsx`); it asks the main session. Each step's or slice's plan waits for the user's explicit go-ahead to start; after it, files in the plan are written without per-file approval (decided Dec 11).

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
- Slice gate: the user reviews the running app. Lanes merge locally, with no pull requests; `main` is pushed only after their yes (decided Dec 10).

**4. Sessions and handoffs.** One session per step: plan a slice, integrate it, or fix review findings. `/checkpoint` closes each step (verify, commit, handoff, then `/clear`); `/compact` when context gets heavy mid-step. The handoff lives at `private/session_handoff.md`.

**5. Model use while building (decided Dec 10).** The same tiers apply to Claude Code work, matched to the job and never to a fixed model name:
- Top tier: planning in Plan Mode, architecture decisions, hard debugging, and security review of slices that touch accounts.
- Mid tier: the main build, lane builders, the test writer and the fresh-eyes code review.
- Smallest tier: mechanical lookups such as running tests, listing files and fetching known content.
- Each subagent is launched with its tier chosen explicitly. Check `/model` for the current lineup and pick the model that fills each tier, including a planning mode that uses the top tier only for planning when one is offered.

**6. Checkpoint nudges.** One or two lines starting "Checkpoint:" when multi-file work starts, when a lane or slice is ready for its gate, when a slice merges, and when context is heavy.

## Out of scope (v1)
- Follow-up nudges and proposal tracking (dropped Dec 10).
- Unread badges (dropped Dec 10).
- AI picking, ranking or summarizing news. Dossier briefs summarize only the user's own meeting facts.
- Sending or drafting email.
- Anything that touches LinkedIn.
- Scheduled refreshes; the app refreshes on first open and on demand.
- Multiple users and hosting.

## Verification
- **Unit tests:** mood back-fill and edit, roll-forward across a weekend, itinerary states by time of day (banner collapse, dossiers collapsing when their meetings end, shutdown opening), company matching (name match and override file), the quote check, the priority ID check, budget refusal, the secret check.
- **`npm run smoke`, invented data:** both check-ins, editing a past day, the mood heatmap, a fixture meeting producing a dossier with a brief whose statements all pass the quote check, early shutdown. Repeatable and safe to keep in the repo.
- **`npm run smoke:live`, the user's real accounts, from slice 2:** uses `private/`, results never committed, part of each integration gate. Confirms the real Calendar, Gmail, Notion, Anthropic and GitHub return what the code expects. Roll-forward runs against a separate "Codesplosion Digest test" task list, so real tasks never move during testing.
- **`npm run eval`** for both AI tasks.
- **Context tracking:** token totals from fixture session logs, with message content never read.
- **Clean clone:** the README setup works with `private/` copied in.
- **Browser:** keyboard navigation, mobile width, reduced motion.
