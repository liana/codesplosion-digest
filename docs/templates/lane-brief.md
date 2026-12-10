# Lane brief: {slice} / {lane}

Branch: `{slice}/{lane}` · Worktree: `../CodesplosionDigest-wt/{slice}-{lane}`

## Goal
One or two sentences: what this lane delivers and how the user will see it.

## Owns
The only files and folders this lane may create or change.

## Builds against
The contracts in `src/contracts` and models in `prisma/schema.prisma` this lane reads. Contracts are fixed for the lane. If one is wrong, stop and report it to the main session; never edit it here.

## Done when
- Each behavior below works, with a test for every rule:
  - {behavior}
- `npm run verify` passes in the worktree.
- The builder has read its own full diff against this brief and removed anything outside it.

## Out of scope for this lane
Anything another lane owns, and anything not listed under Goal.

## Report back
What changed (files), which tests were added, what `npm run verify` printed, and anything left open.
