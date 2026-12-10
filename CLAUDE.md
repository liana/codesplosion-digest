# Codesplosion Digest

Single-user, local-first daily workspace for a solo AI product engineering consultancy: morning extras (horoscope, weather, quote, mood), meeting dossiers, quiet-thread nudges, a shutdown card, AI and Healthcare newsletter lanes, and token and GitHub pace.

## Status
Step 0 (workspace) done. Next: Phase 1, PRD Module A, drafted in chat before anything is written. The current state and open loops are in `private/session_handoff.md`.

## Where things live
- `docs/build-plan.md`: the approved plan, decisions and execution sequence. Read it before changing anything.
- `docs/PRD.md`: product requirements (Phase 1).
- `docs/templates/lane-brief.md`: the brief every lane builder gets.
- `private/`: secrets (`secrets.env`), personal data and the handoff. Gitignored, copied between machines by hand.

## Commands
- `npm run verify`: secret check on every tracked file, then tests. Typecheck and lint join it when the app is scaffolded in slice 1. Run it before every commit and merge.
- `npm test` · `npm run check:secrets`
- `npm run hooks`: run once per clone. Installs the pre-commit secret check and passes every hook through to any machine-wide hooks.

## Hard rules
- Secrets live only in `private/secrets.env`, entered through a hidden prompt. Never in chat, code, fixtures, docs or commit messages.
- No repo file names the user's employer or where the app was developed. Fixtures use invented clients, people and emails.
- Nothing is ever fetched from LinkedIn.
- Gmail and Calendar are read-only. Google Tasks is the one write: moving a due date at roll-forward. The app never sends mail.
- The dev server binds to 127.0.0.1 only.
- AI runs only through the gateway in `src/lib/ai/`, for registered tasks, under the weekly budget.
- The news list keeps exactly the sources in `docs/build-plan.md`. Add none without the user's approval.

## How we build: one loop per slice
1. **Slice start** (Plan Mode, main session): run `/slice-start`. Contracts first: Zod types in `src/contracts` and Prisma models, committed on `main`.
2. **Lanes** in parallel git worktrees, one branch each (`slice1/data`, `slice1/ui`), each with a lane brief. Slices 1 and 2: the main session launches builders as subagents with worktree isolation. From slice 3: the user opens a `claude` session in each worktree.

| Lane | Owns | Never touches |
|---|---|---|
| Data | `src/services`, `src/lib`, `src/app/api`, `scripts`, their tests | components, pages, styles |
| UI | `src/components`, page files, `globals.css`, fixture-backed views | services, routes, schema |
| Contracts | `src/contracts`, `prisma/schema.prisma`, `src/config` | Main session only. A lane that needs a change asks for it. |

3. **Gates.** Nothing is done because it compiles.
   - Lane gate: `npm run verify` passes in the worktree, and the builder reviews its own diff against the brief.
   - Integration gate on `main` after a local merge: `npm run verify`, `npm run build`, `npm run smoke`, and a browser check with screenshots at desktop and mobile width.
   - Fresh-eyes review: a reviewer subagent that never saw the build runs `/code-review` on the merged diff, plus `/security-review` for anything touching Google, GitHub, Anthropic or `private/`. Fix findings before showing the slice.
   - Slice gate: the user reviews the running app. Push `main` only after their yes. No pull requests.
4. **Sessions.** One session per step: plan a slice, integrate it, or fix review findings. End each step with `/checkpoint`.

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
