// The structured output each AI task must return. The gateway parses every response with these
// schemas; a parse failure ends the call (outcome SCHEMA_FAIL) with no second request.
// The quote check and ID check run after parsing and live in src/lib/ai/, not here.
import { z } from "zod";

// Every source block in a brief prompt is labeled with one of these.
// email:<Gmail thread ID> or page:<Notion page ID>.
export const SourceId = z.string().regex(/^(email|page):[A-Za-z0-9-]+$/);
export type SourceId = z.infer<typeof SourceId>;

export const BRIEF_STATEMENTS = { min: 2, max: 4 } as const;

export const BriefStatement = z.object({
  text: z.string().trim().min(1).max(280),
  quote: z.string().trim().min(1).max(500), // verbatim from the source named by sourceId
  sourceId: SourceId,
});
export type BriefStatement = z.infer<typeof BriefStatement>;

export const BriefOutput = z.object({
  statements: z.array(BriefStatement).min(BRIEF_STATEMENTS.min).max(BRIEF_STATEMENTS.max),
});
export type BriefOutput = z.infer<typeof BriefOutput>;

export const PriorityCitation = z.object({
  kind: z.enum(["task", "meeting"]),
  id: z.string().min(1), // a Google Tasks ID or a Calendar event ID that was in the input
});
export type PriorityCitation = z.infer<typeof PriorityCitation>;

export const PriorityOutput = z.object({
  text: z.string().trim().min(1).max(200),
  citations: z.array(PriorityCitation).min(1),
});
export type PriorityOutput = z.infer<typeof PriorityOutput>;
