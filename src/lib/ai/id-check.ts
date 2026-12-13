// Gate 4 (docs/ai-guidelines.md): each priority citation must name a task or meeting that was in the input.
import type { PriorityCitation, PriorityOutput } from "../../contracts/ai.ts";

export type IdCheck = { valid: PriorityCitation[]; invalid: PriorityCitation[] };

export function idCheck(output: PriorityOutput, known: { taskIds: ReadonlySet<string>; meetingIds: ReadonlySet<string> }): IdCheck {
  const valid: PriorityCitation[] = [];
  const invalid: PriorityCitation[] = [];
  for (const citation of output.citations) {
    const ids = citation.kind === "task" ? known.taskIds : known.meetingIds;
    (ids.has(citation.id) ? valid : invalid).push(citation);
  }
  return { valid, invalid };
}
