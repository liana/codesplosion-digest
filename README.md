# Codesplosion Digest

Codesplosion Digest is a single-user daily workspace for a solo AI product engineering consultant. It collects the facts a day needs from the consultant's own calendars, inbox, task list and notes, and lays them out in the order the day runs, so meeting preparation and end-of-day admin become reading. It runs on the consultant's machine, stores its records in a local SQLite file and reads each account over plain REST.

## The problem it solves

A solo consultant handles sales, delivery and operations alone. Preparing for one meeting means opening the calendar event, searching the inbox for each attendee, finding the company's notes, scanning them for unfinished action items, then checking the company's website and news. On a day with several meetings, that preparation takes over the morning or gets skipped. The end of the day has the same gap: unfinished tasks are moved by hand, nothing records what shipped, and the next morning starts without a chosen priority. The full problem statement, KPIs, persona and requirements are in `docs/PRD.md`.

## What it does

The Today page opens on a context banner with weather, a quote, a horoscope and morning and evening mood check-ins over a mood history. Below it, the day runs as an itinerary. Meeting dossiers sit at their start times and collapse as each meeting ends, and a Shutdown card that records what shipped and sets tomorrow's priority. An all-day column beside them holds the priority chosen the night before, today's tasks with checkboxes, and a Pulse card for AI spend, coding-session size and code activity. Three newsletter pages, AI, Healthcare and Home & Design, show items as their publishers wrote them, each linked to the original.

A dossier is the one-screen preparation for a meeting. It shows the attendees, their last 5 email threads, the company's stage (prospect or contract), its website's own description, its recent news and the unchecked action items from its notes, grouped by subject page.

## How it is built

The app is one Next.js App Router project. Server components call services directly, so tokens never reach the browser, and API routes parse every request with a Zod contract before calling one service. Code is layered: components render props, services hold the business logic as plain functions, `src/lib` wraps the database, the AI gateway, Google auth and fetching, and `src/config` holds every business rule as data. The full package list, pins and source tree are in `docs/tech-stack.md`.

| Decision | Reason |
|---|---|
| Local-first, one SQLite file through Prisma | One user on one machine. Prisma gives a typed client and forward-only migrations for a few small tables |
| Plain REST for Google and Notion, no SDKs | Each account takes a handful of read calls with a bearer token |
| Calendar days stored as `"YYYY-MM-DD"` strings | The app runs in one time zone, and a string day never shifts across midnight UTC |
| Derived values computed at read time | The daily mood score, KPI rates and weekly spend can never drift from their inputs |
| Account facts read live and never stored | Tasks, threads, attendees and notes stay owned by their source accounts |
| Sproutworks CSS tokens instead of Tailwind | An approved deviation from the coding conventions |

## How it uses AI

AI writes two things: a brief of 2 to 4 statements for each dossier and a draft of tomorrow's priority. Both work only from facts the app has already collected, and code checks every output before it is shown. Each brief statement quotes its source email or note, and code drops any statement whose quote is missing from that source. Each priority cites a real task or meeting, and code confirms the ID. Dossier facts render first, so a failed or refused brief costs only the summary. Every call runs through one gateway under a weekly budget of $1.50 and is logged with its tokens and cost. AI never picks or summarizes news, sends mail or writes to any account. The full contract is in `docs/ai-guidelines.md`.

## Data contracts

`prisma/schema.prisma` holds the stored records: mood entries, the day's quote and horoscope, refresh runs and source status, cached news items, dossier readiness, checked briefs keyed by input hash, the day's shutdown record, priorities and the AI call log. The KPIs in `docs/PRD.md` are counted from these rows. `src/contracts/` holds the Zod shapes shared by routes, services and components: `ai.ts` for the model output schemas, `views.ts` for what pages render, `requests.ts` for what routes accept.

## External dependencies

Every external source has a confirmed access path from the access checks of Dec 10 and 11: Google Calendar, Gmail and Tasks across two accounts on one OAuth client, a read-only Notion connection, the Anthropic Admin usage and cost endpoints, a read-only GitHub token, each news feed, Astrostyle, stoic-quotes.com and Open-Meteo. One choice is deferred without blocking any earlier slice: which Anthropic usage endpoints the Pulse card reads is decided in slice 5. No feature depends on an integration that does not exist yet.

## Working on it

Secrets live only in `private/secrets.env`, which is gitignored and written by `npm run setup:secrets`. `npm run verify` runs the secret check, lint, typecheck and the tests, and is required before every commit. `CLAUDE.md` describes the build workflow, and `docs/build-plan.md` holds the approved plan and its dated decisions.

## Setup

Use Node 26 (`.nvmrc`). On a fresh clone:

1. `npm install` installs the pinned packages and generates the Prisma client.
2. Restore what git doesn't carry. On the other machine, `npm run pack:private` writes `~/codesplosion-private-YYYY-MM-DD.tar.gz`, outside the repo, and prints the path. The archive holds `private/` and the two Claude Code scripts under `claude-home/`. It leaves out the database, so the new machine starts with empty history apart from the mood import. Move it by AirDrop or USB, never email or a cloud drive, because it holds the secrets. Unpack it in the repo root with `tar -xzf <archive>`, which restores `private/` in place.
3. `npm run hooks` installs the pre-commit secret check, once per clone. The check also refuses the names and email addresses listed in `private/personal-details.txt`, one per line, and stops if that file is missing.
4. `npx prisma migrate deploy` creates the local database at `prisma/digest.db`.
5. `npm run import:mood` loads `private/mood-export.json` into the mood history. Running it twice changes nothing.
6. `npx playwright install chromium`, once per machine, for the smoke tests.
7. `npm run verify`, then `npm run build`, then `npm run smoke`. Smoke starts the built app on a free local port with a throwaway database and invented context sources, then clicks through Today in Chromium, so it needs the build first.
8. `npm run dev` serves the app on `http://127.0.0.1:3000`. The dev and start servers bind to 127.0.0.1 only.

Before a commit, run `npm run verify`, which runs the secret check, lint, typecheck and the tests.

After a schema change, restart the dev server. `src/lib/db.ts` keeps one Prisma client for the life of the process, so a running server doesn't see new columns until it restarts.

## Claude Code configuration

Two machine-wide pieces live in `~/.claude`, outside this repo. `npm run pack:private` carries both under `claude-home/`; copy them into `~/.claude` on the new machine. Both read the session transcript, never message content beyond token counts.

- **Context guard hook** (`~/.claude/hooks/context-guard.sh`) warns before a prompt when the session is near 100K, 150K and 200K tokens. Add it to `~/.claude/settings.json` under `hooks.UserPromptSubmit`: `{ "hooks": [{ "type": "command", "command": "bash $HOME/.claude/hooks/context-guard.sh" }] }`.
- **Status line** (`~/.claude/statusline-context.sh`) shows the model and folder, followed by the current context size. Add it as `"statusLine": { "type": "command", "command": "$HOME/.claude/statusline-context.sh", "refreshInterval": 300 }`.

Make both scripts executable with `chmod +x`.

## Commands

`npm run dev` · `npm run build` · `npm run start` · `npm run verify` · `npm test` · `npm run lint` · `npm run typecheck` · `npm run smoke` · `npm run import:mood` · `npm run pack:private` · `npm run check:secrets` · `npm run setup:secrets` · `npm run check:google` · `npm run hooks`

`build` downloads the three web fonts once and serves them from the app afterward.
