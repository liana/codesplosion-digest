---
name: slice-start
description: Start a Phase 5 slice. Reads the slice from the build plan, writes contracts first, proposes lanes with file ownership, writes lane briefs and creates a worktree per lane. Use when the user approves a slice or says to start one.
---

Run this in Plan Mode. Nothing is written until the user approves the lane split.

1. Read `docs/build-plan.md` (the slice and the Development approach) and `private/session_handoff.md`.
2. List what the slice delivers, then propose:
   - The contracts it needs: Zod types in `src/contracts`, Prisma models, config in `src/config`.
   - The lanes (usually Data and UI), each with the files it owns, using the ownership table in `CLAUDE.md`. No file may belong to two lanes.
   - The order: contracts first, then lanes in parallel. Say if a lane must wait on another, and why.
3. After the user approves:
   - Write the contracts on `main`, run `npm run verify`, and commit them.
   - For each lane, fill `docs/templates/lane-brief.md` and save it to `private/lanes/{slice}-{lane}.md`.
   - Create each worktree: `git worktree add ../CodesplosionDigest-wt/{slice}-{lane} -b {slice}/{lane}`, then copy `private/` into it so the lane can run the app.
4. Launch one background builder subagent per lane (mid tier), each told to read its brief, work only inside its worktree, and commit on its branch when its lane gate passes. When several streams run at once (a wave), commit the seams on `main` before creating worktrees: stub modules with final signatures for every file two streams would otherwise share.
5. End with one line: "Checkpoint: lanes running. When each reports back, its lane gate runs next."
