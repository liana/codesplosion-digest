# Codesplosion Digest: the consultancy's daily workspace

## Context
Liana is launching Codesplosion LLC, an AI product engineering consultancy, and wants one local app that runs her day as a solo consultant. It prepares her for client meetings, nudges when a warm thread goes quiet, closes each day with a shutdown card, and keeps her current on AI and healthcare. It also keeps the morning extras she likes: horoscope, weather, quote of the day and the mood tracker.

The app stands alone. It has its own repo, database and fetchers, and imports nothing from daily-digest or Sproutworks at runtime. Patterns and code get copied in and adapted. It follows the Sproutworks development approach: this plan first, then gated phases (PRD modules locked one at a time, stack and AI docs, schema and contracts, dependency review, then slices approved up front and built end to end).

**Accounts and secrets (decided Dec 10).** All connected accounts are Liana's personal ones: Google (info@codesplosion.com), GitHub (liana) and her Anthropic API account. Every secret lives in one gitignored folder, `private/`, which she copies between machines by hand; everything else is pushed to GitHub and pulled down.
- `private/secrets.env`: Anthropic API key, Anthropic Admin API key (usage report only), Google OAuth client ID, secret and refresh token, GitHub fine-grained read-only token, contact email for the fetcher's user agent.
- `private/mood-export.json`: the one-time mood export from daily-digest.
- `npm run setup:secrets` prompts for each value with hidden input and writes `private/secrets.env`. Secrets are never typed into chat. A pre-commit check refuses any commit that touches `private/` or contains a key pattern.
- No repo file names her employer or where the app was developed (same rule as Sproutworks).

Repo: `~/Claude/CodesplosionDigest`, pushed to a private `liana/codesplosion-digest`.

## Decided so far (Dec 10)
- Standalone app; Sproutworks style and palette (glasshouse, frost, moss, stem, pollen, sky, first-light; Bricolage Grotesque, Atkinson Hyperlegible Next, Martian Mono; the dawn strip as signature).
- Newsletters: one combined list from daily-digest and Sproutworks, split into two lanes on separate pages: **AI** (AI outside healthcare) and **Healthcare** (healthcare, including healthcare AI).
- Fetching: Sproutworks' polite once-a-day fetcher, sources in one config file, link-only for platforms whose terms ban fetching.
- Horoscope: the Sproutworks approach (Astrostyle Virgo daily text, verbatim, first sentences, credited, Read more link, no fallback).
- Weather and quote of the day: included, read by the app itself from public sources.
- Mood: import past entries from daily-digest; add back-fill and edit for any past day; add a mood-over-time graph.
- Front page holds horoscope, mood, weather and quote, with the work cards below. Layout recommendation: the single column that follows the day (Option B).
- Token usage and GitHub activity (github.com/liana) shown on the front page.
- Shutdown card: logs what shipped, rolls unfinished tasks forward, drafts tomorrow's top priority.
- Gmail and Google Calendar (info@codesplosion.com) feed Pre-Meeting Dossiers and Follow-Up Nudges.
- **Nudges (decided Dec 10):** no proposal tracking. A nudge appears for a warm thread that has gone quiet for more than 4 business days. Show only: the nudge links to the Gmail thread and Liana writes the reply. Gmail stays read-only. A warm thread is one where both sides have written and the other side has the next move or the conversation stalled; the exact rule is set in PRD Module D.
- **Dossier (decided Dec 10):** attendees, past email threads with them, the company's website and news, and open items from earlier meetings. LinkedIn is never fetched.
- **Token usage (decided Dec 10):** Anthropic API account usage and cost, from Anthropic's Admin usage and cost report. The Admin key can manage the org, so the app calls only the read-only usage and cost endpoints.
- **Newsletters (decided Dec 10):** both sources. Subscribed newsletters are read from the inbox by sender; the rest come from public feeds. Keep exactly the sources already shared and add none. TechCrunch (biotech and health feed) goes in the Healthcare lane; the Market Pulse lane is dropped, since it depended on LinkedIn connections.
- **News format (decided Dec 10):** the Industry/NewsView format both apps share. Items show the feed's own title and summary, or an inbox issue's subject, sender and opening lines, with a link. No AI picking or framing.
- **Tasks (decided Dec 10):** Google Tasks on info@codesplosion.com, through the same Google OAuth. Roll-forward moves an unfinished task's due date to the next business day, which needs the read-write `tasks` scope.

## Pages
```
┌ Codesplosion Digest   Today ▾              Updated 6:58 AM ─┐
│ DAWN: greeting · weather · horoscope · quote                │
│ Morning mood check-in                                       │
├ TODAY ──────────────────────────────────────────────────────┤
│ Top priority (drafted at last night's shutdown)             │
│ Meetings, each opening to its dossier                       │
│ Nudges: warm threads quiet more than 4 business days        │
├ EVENING ────────────────────────────────────────────────────┤
│ Shutdown: shipped · carried forward · tomorrow's priority   │
│ Evening mood check-in                                       │
├ PACE ───────────────────────────────────────────────────────┤
│ Tokens this week · GitHub activity this week                │
└─────────────────────────────────────────────────────────────┘
```
- **Today:** as above. Header dropdown navigation, same as Sproutworks.
- **AI** and **Healthcare:** the Sproutworks Industry page structure (hero card, magazine grid, compact cards with a source-colored rule), one lane each.
- **Mood:** graph of daily scores over time (week, month, all), plus a calendar to fill in or change any past morning or evening answer.
- **Admin:** sources, connections (Google, GitHub, Anthropic), refresh history, backups.

## Data sources and access
| Source | Access | Used for |
|---|---|---|
| Gmail (info@codesplosion.com) | Google OAuth desktop app, `gmail.readonly` | Newsletters by sender, quiet warm threads, dossier history |
| Google Calendar | Same OAuth, `calendar.readonly` | Today's meetings, dossiers |
| Newsletter feeds | Polite fetcher (copied from Sproutworks `src/lib/fetch`) | Lanes, for sources not read from mail |
| Astrostyle | Feed, Virgo text only (copy `src/services/feeds/horoscope.ts`) | Horoscope |
| Weather | Open-Meteo (no key), to verify in Phase 4 | Dawn strip |
| Quote | Public quote source with terms checked in Phase 4 | Dawn strip |
| Google Tasks | Same OAuth, `tasks` scope | Shutdown card: shipped, roll-forward |
| GitHub | REST API with a fine-grained read-only token | Activity, shipped log |
| Anthropic usage and cost | Admin API usage and cost report, read-only endpoints | Pace card |
| Mood history | One-time JSON export of daily-digest `MoodEntry` | Mood graph |

## AI use (Sproutworks gateway pattern)
Everything is deterministic code except a small set of registered tasks run through one gateway (copy Sproutworks `src/lib/ai/`, `src/config/models.ts`): single-shot calls, Zod-structured output, timeouts, a logged `AiCall` table, and a weekly budget cap that refuses calls past it. Registered tasks: dossier summary and tomorrow's priority draft. Nudges, task roll-forward, lanes, news display and the mood graph are rules, not AI.

## Reuse map
- From Sproutworks: `src/app/globals.css` tokens and dawn strip, `MorningStrip.tsx`, `src/lib/fetch` (polite fetcher, never-fetch hosts), `src/services/feeds/*` and freshness gate, Industry page structure, `src/lib/ai/` gateway and budget, backups (`src/config/backup.ts`, restore script), layering rules and ESLint boundaries, `src/lib/db.ts`.
- From daily-digest: `MoodMomentum.tsx` (six-emoji scale, morning/evening, week strip, week narrative), `MoodEntry` model, the news source list in `src/config/news-sources.ts`.

## Execution sequence (each step gated on approval)
0. **Workspace:** `~/Claude/CodesplosionDigest`; first commit is `.gitignore` (`private/`, `.env*`, `*.db`), the pre-commit secret check, `CLAUDE.md`, `docs/`.
1. **Phase 1:** PRD Modules A to D, locked one at a time in `docs/PRD.md`. Module A drafted in chat first.
2. **Phase 2:** tech stack doc and AI guidelines doc.
3. **Phase 3:** Prisma schema, API and view contracts (Zod), AI output schemas.
4. **Phase 4:** dependency review (Google OAuth app setup, which newsletters arrive by mail vs. feed, feed freshness and terms, weather and quote sources, Anthropic Admin API access, the task tool) and README.
5. **Phase 5, slices approved one at a time:** proposed order
   1. Morning: shell, dawn strip, horoscope, weather, quote, mood (with import, back-fill, edit, graph).
   2. Reading: AI and Healthcare lanes.
   3. Client work: Google connection, meetings, dossiers, nudges.
   4. Day close: Google Tasks, shutdown card, GitHub and token pace.
   UI follows the frontend design process before component code (token system from Sproutworks, layout wireframes, critique, approval).

## Open questions
1. The exact warm-thread rule, settled in PRD Module D.

## Development approach
Every slice runs through the same loop. The main session plans and integrates; builders and reviewers work in parallel where the work allows it.

**1. Slice start (main session, Plan Mode).** Read the slice from the build plan, then write the slice's contracts first: Zod types in `src/contracts` and the Prisma models. Contracts are the seam that lets the lanes run in parallel without guessing each other's shapes. Commit them on `main`.

**2. Lanes, in parallel worktrees.** Each lane gets its own branch and git worktree (`slice1/data`, `slice1/ui`) and a written lane brief: goal, the files it owns, the contracts it builds against, and its done criteria. For slices 1 and 2, builders are subagents launched with worktree isolation and coordinated from the main session. From slice 3, Liana runs lanes herself by opening a separate `claude` session in each worktree folder (decided Dec 10).
| Lane | Owns | Never touches |
|---|---|---|
| Data | `src/services`, `src/lib`, `src/app/api`, `scripts`, their tests | components, pages, styles |
| UI | `src/components`, page files, `globals.css`, fixture-backed views | services, routes, schema |
| Contracts | `src/contracts`, `prisma/schema.prisma`, `src/config` | Main session only; a lane that needs a change asks for it |

**3. Gates.** Nothing is done because it compiles.
- Lane gate, in the worktree: `npm run verify` (typecheck, lint, tests, secret check) passes, and the builder reviews its own diff against the lane brief.
- Integration gate, on `main` after merging the lanes: `npm run verify`, `npm run build`, `npm run smoke` (fixture smoke script), and a browser check with screenshots at desktop and mobile width.
- Fresh-eyes review: a separate reviewer subagent that never saw the build reads the merged diff with `/code-review`, and `/security-review` for anything touching Google, GitHub, Anthropic or `private/`. Findings are fixed before the slice is shown.
- Slice gate: Liana reviews the running app. Lanes merge into `main` locally once the lane and integration gates pass, with no pull requests; `main` is pushed only after her yes (decided Dec 10).

**4. Sessions and handoffs.** One session covers one step: planning a slice, integrating it, or fixing review findings. At the end of each step the checkpoint routine commits, writes the handoff and recommends `/clear`; mid-step, when context gets heavy, it recommends `/compact`. The handoff follows the ai-governance template (summary, milestones, open loops, intent) and lives at `private/session_handoff.md`, so it stays out of git and travels with the manual copy of `private/` (decided Dec 10).

**5. Checkpoint nudges.** At four moments the agent adds one or two lines that start with "Checkpoint:":
- Starting multi-file work: suggest Plan Mode, the slice split and worktrees.
- A lane or slice ready: say which gate runs next.
- A slice merged: commit, push, run `/handoff`, then `/clear`.
- Context heavy or the topic changing: `/compact` or a handoff and fresh session.

**Helpers (built in step 0)**
- `npm run verify`: typecheck, lint, tests and secret check in one command. `npm run smoke`: seeds fixtures and exercises each slice's golden path.
- Project skills in `.claude/skills/`: `/slice-start` (reads the slice, proposes lanes and ownership, writes lane briefs, creates worktrees), `/checkpoint` (runs verify, commits, updates the handoff, recommends `/clear`; follows ai-governance `ship-it.md`), `/handoff` (writes `session_handoff.md` from the template).
- `docs/templates/lane-brief.md`: the brief every builder gets.
- Secret check: `scripts/check-secrets.ts` refuses staged files under `private/` and key patterns. `.githooks/pre-commit` runs it and then calls the machine's existing global hook, so a machine-wide `core.hooksPath` keeps running. On a machine with no global hooks it runs alone.

**What CLAUDE.md holds (index, under 200 lines):** stack and commands; where things live (build plan, PRD, contracts, config); hard rules (secrets only in `private/`, no employer references, LinkedIn never fetched, Gmail read-only, dev server on 127.0.0.1, AI only through the gateway); the lane ownership table; the gates; the checkpoint nudge rule; pointers to the three skills.

## Verification
- Unit tests for the rules: mood scoring and back-fill, lane assignment, quiet-thread detection in business days, task roll-forward, feed freshness, budget refusal.
- Smoke test with invented fixtures: refresh, both mood check-ins, edit a past day, graph renders, a fixture meeting produces a dossier, a fixture thread quiet for 5 business days produces a nudge and one quiet for 3 doesn't, shutdown rolls an unfinished task to tomorrow.
- Clean clone: README setup works on a fresh clone with `private/` copied in by hand.
- Secrets: `git status` and the pre-commit check confirm nothing under `private/` is ever staged.
- Browser check: keyboard navigation, mobile width, reduced motion.
