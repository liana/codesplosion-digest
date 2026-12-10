---
name: checkpoint
description: Close out a step. Runs verify, commits, updates the handoff and says whether to clear or compact. Use when a lane, a merge, a fix round or a planning step finishes, or when the user says checkpoint.
---

1. Run `npm run verify`. If it fails, stop, show the failure and fix it before anything else. Never commit past a failed verify.
2. Run `git status` and `git diff --stat`. Confirm nothing under `private/` is staged and every changed file belongs to this step.
3. Commit with a message that says what the step delivered. Commit and push only what the user has approved; push `main` only after their slice-gate yes.
4. Apply the ai-governance ship-it checklist where it fits: PRD updated if a feature changed, `CLAUDE.md` pointers updated if new docs or config were added.
5. Run `/handoff`.
6. Finish with one "Checkpoint:" line:
   - Step finished: "Checkpoint: committed. Run /clear and start the next step fresh."
   - Mid-step but context is heavy: "Checkpoint: committed. Run /compact to keep going in this session."
