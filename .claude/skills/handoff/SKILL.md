---
name: handoff
description: Rewrite private/session_handoff.md so the next session, on either machine, can resume without this one. Use at the end of a step, before /clear, or when the user says exit or handoff.
---

Rewrite `private/session_handoff.md` (never committed) with these sections, short and accurate:

- **Executive Summary:** one paragraph. Which phase or slice, what works, what doesn't.
- **Completed Milestones:** what this session finished, with commit hashes.
- **Open Loops:** each unresolved question, blocked item or deferred decision, with enough context to pick it up cold.
- **Lanes:** for each active worktree, its branch, its brief, and whether its lane gate passed.
- **Contextual Intent:** why decisions were made this session, so a later session doesn't undo them.
- **Next step:** the one thing the next session starts with.

Then list every open loop in chat for the user, not only this session's.
