# Codesplosion Digest

Single-user, local-first daily workspace for a solo AI product engineering consultancy. Today: a context banner (weather, quote, horoscope, mood) over a day itinerary: meeting dossiers and shutdown in time order, beside an all-day column (top priority, Google Tasks, pulse for Anthropic, Claude Code context and GitHub). Three newsletter pages: AI, Healthcare and Home & Design.

## Status
Steps 0 to 4 done (Dec 10 to 13). Every slice is built, reviewed and pushed (Dec 13): 1 (shell, banner, mood), 2 (Google Tasks and Shutdown), 3a and 3b (AI gateway, live dossiers and briefs, tomorrow's priority), 4a and 4b (newsletters from feeds and the Gmail labels) and 5 (Pulse). Dec 13 cleanup done: the clean-clone check, a shared edit pattern for the priority and shipped note, unchecking tasks, the Pulse cache, single-flight news refresh, per-source minimum on news pages, and the full move archive. Next: the live test on a workday, the browser check of focus and reduced motion, and moving the workspace to the personal machine. The current state and open loops are in `private/session_handoff.md`.

## Where things live
- `docs/build-plan.md`: the approved plan, decisions and execution sequence. Read it before changing anything.
- Coding conventions: ai-governance `core-standards/coding-conventions.md` (short core rules) and `core-standards/coding-standards.md` (layered architecture, data separate from presentation, testing rules, Code Review Checklist). Approved deviation: Sproutworks CSS tokens instead of Tailwind.
- `docs/PRD.md`: product requirements, Modules A to D, locked. Requirements carry their slice in the Stage column.
- `docs/tech-stack.md`: pinned packages and why, what was deliberately left out, the `src/` tree with lane ownership. No install outside it without the user's approval.
- `docs/ai-guidelines.md`: the two AI tasks, verification gates, error contract, budget (resets Monday), evals.
- `docs/templates/lane-brief.md`: the brief every lane builder gets.
- `prisma/schema.prisma` and `src/contracts/`: the data contracts (locked Dec 13). Days are `"YYYY-MM-DD"` strings; derived values are computed at read time.
- `private/`: secrets (`secrets.env`), personal data and the handoff. Gitignored, copied between machines by hand.

## Commands
- `npm run verify`: secret and personal details check on every tracked file, lint, typecheck, then tests. Run it before every commit and merge.
- `npm run dev` (127.0.0.1:3000) · `npm run build` · `npm test` · `npm run lint` · `npm run typecheck` · `npm run check:secrets`
- `npm run smoke`: Playwright against a throwaway database and fixture sources, no outside network. Needs `npx playwright install chromium` once.
- `npm run import:mood`: one-time import of `private/mood-export.json`; safe to re-run.
- `npm run pack:private`: bundles `private/` and the two `~/.claude` scripts into one archive outside the repo for moving between machines.
- `npm run setup:secrets`: hidden-input prompt that saves keys to `private/secrets.env`. Run it in a separate terminal; it refuses piped input.
- `npm run check:google`: read-only Google access check. Signs in both accounts on 127.0.0.1:3000 and saves their refresh tokens; `--sign-in` redoes both.
- `npm run hooks`: run once per clone. Installs the pre-commit secret check and passes every hook through to any machine-wide hooks.

## Hard rules
- Secrets live only in `private/secrets.env`, entered through a hidden prompt. Never in chat, code, fixtures, docs or commit messages.
- The user's name and email addresses stay out of the repo. They are listed in `private/personal-details.txt`, and the secret check refuses any file that contains one. The two AI prompts are the only exception.
- No repo file names the user's employer or where the app was developed. Fixtures use invented clients, people and emails.
- Nothing is ever fetched from LinkedIn.
- Google is two accounts on one OAuth client: the work account for Calendar and Tasks, the personal account for Calendar and Gmail. Both calendars are treated alike. The app reads only the Gmail labels listed in `docs/build-plan.md`.
- Gmail and Calendar are read-only. Google Tasks has three writes: completing a task, unchecking a completed task, and moving a due date at roll-forward. The app never sends or drafts mail.
- Notion is read-only, through the "Codesplosion" connection scoped to the Codesplosion page. Companies live under Prospects and Contracts; see `docs/build-plan.md`.
- Client data (company-domain overrides, notes, email) never goes in the repo. Overrides live in `private/company-domains.json`.
- Claude Code session logs are read for token counts only, never message content.
- Live smoke tests use the "Codesplosion Digest test" task list, never the real one.
- The dev server binds to 127.0.0.1 only.
- AI runs only through the gateway in `src/lib/ai/`, for the two registered tasks (dossier brief, tomorrow's priority), under the $1.50 weekly budget. Every brief statement passes the quote check; every priority passes the ID check. AI never picks or summarizes news.
- The news list keeps exactly the sources in `docs/build-plan.md`. Add none without the user's approval.

## How we build: one loop per slice
**Approval in build sessions:** present the step's or slice's plan and write nothing until the user explicitly confirms the start. After that one confirmation, every file in that plan is written without asking per file. Stop and ask only for a change outside the approved plan, anything outward-facing (push, external service), or a failed gate.

1. **Slice start** (Plan Mode, main session): run `/slice-start`. Contracts first: Zod types in `src/contracts` and Prisma models, committed on `main`.
2. **Lanes** in git worktrees, one branch each, each with a lane brief. Slice 1: one builder lane (`slice1/build`) owning data and UI, since it touches no accounts. From wave 1: one builder lane per stream, plus a tests lane for slice 2 (`slice2/tests`) because it writes to Google Tasks. The main session first commits contracts, config and seams (stubs with final signatures) on `main`, then runs each lane as a background subagent in its worktree, with its brief as the prompt (decided Dec 13). Lanes never edit `src/services/today.ts`, `src/services/refreshers.ts`, `package.json`, `globals.css` or `layout.tsx`. Streams merge in finishing order, slice 2 first when ready; open streams rebase.

| Lane | Owns | Never touches |
|---|---|---|
| Data | `src/services`, `src/lib`, `src/app/api`, `scripts`, their tests | components, pages, styles |
| UI | `src/components`, page files, `globals.css`, fixture-backed views | services, routes, schema |
| Tests | Tests from the contracts and PRD acceptance criteria, written without reading the builders' code | production code |
| Contracts | `src/contracts`, `prisma/schema.prisma`, `src/config` | Main session only. A lane that needs a change asks for it. |

3. **Gates.** Nothing is done because it compiles.
   - Lane gate: `npm run verify` passes in the worktree, and the builder reviews its own diff against the brief.
   - Integration gate on `main` after a local merge: `npm run verify`, `npm run build`, `npm run smoke` (invented data), `npm run smoke:live` from slice 2 (real accounts), and a browser check with screenshots at desktop and mobile width.
   - Fresh-eyes review: a reviewer subagent that never saw the build runs `/code-review` against the conventions' Code Review Checklist, plus `/security-review` for anything touching Google, Notion, GitHub, Anthropic or `private/`. Fix findings before showing the slice.
   - Slice gate: the user reviews the running app. Push `main` only after their yes. No pull requests.
4. **Sessions.** One session per step: plan a slice, integrate it, or fix review findings. End each step with `/checkpoint`.

## Model use (by tier, never by name)
Model names change; tiers don't. Check `/model` for which model fills each tier today.
- App AI tasks name a tier in `src/config/models.ts`, the only file with model IDs. App tasks use only `fast` or `balanced`; evals pick the lowest tier that passes. Details: `docs/build-plan.md`, Model tiers.
- Claude Code work: top tier for planning, architecture, hard debugging and account-touching security review; mid tier for building, test writing and code review; smallest tier for mechanical lookups. Set the tier explicitly on every subagent.
- Recommend a cheaper tier when a task doesn't need the current one, and say so when context is large enough that a fresh session is cheaper than continuing.

## Checkpoint nudges
The user is learning this workflow. At these moments, add one or two lines starting with "Checkpoint:" and nothing more:
- Starting multi-file work: suggest Plan Mode, `/slice-start` and worktrees.
- A lane or slice is ready: name the gate that runs next.
- A slice merged: commit, push after the user's yes, `/handoff`, then `/clear`.
- Context is heavy or the topic is changing: `/compact`, or `/handoff` and a fresh session.

## Skills
- `/slice-start`: reads the slice, proposes lanes and file ownership, writes lane briefs, creates worktrees.
- `/checkpoint`: runs verify, commits, updates the handoff, says whether to `/clear`.
- `/handoff`: rewrites `private/session_handoff.md` from the template.
