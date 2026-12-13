# Decisions

Decisions made while building the AI foundation (slice 3a). Eval results are appended below with their date.

## Gateway

- One structured-output request per call through `client.messages.create` with `output_config: { effort, format: zodOutputFormat(schema) }`. The gateway parses the text itself with the task's Zod schema, after the stop reason check, so a refusal or a cut-off answer never reaches a parser. `messages.parse` would parse before the stop reason could be read.
- `thinking` and sampling parameters are never sent. Effort comes from `src/config/models.ts` on every call.
- Refusals fail with outcome `REFUSAL`. There is no fallback (guidelines decision).
- One `AiCall` row per call, written after the quote or ID check so it carries the final outcome and the statement counts. A refused-on-budget call writes a zero-cost row.
- Cost is an integer number of micro-dollars: tokens times the tier's price per million tokens, rounded up. The budget check uses the same arithmetic on the worst case.
- A failed call stores no error text, since SDK errors can carry request details.
- No API key in `private/secrets.env` is `AUTH_ERROR`, logged at zero cost, with no request.

## Checks

- The ID check drops invalid citations and keeps the valid ones. A draft with none left is `ID_FAIL`. The saved draft carries only valid citations.
- A source body containing `</source>` has the tag spaced out in the prompt, so it cannot end its block early.

## Notion

- Listing uses one paginated `POST /v1/search` (a read) because Notion has no GET that lists pages and the config names the root page by title, not ID. Block text uses `GET /v1/blocks/{id}/children`. Nothing is ever written.
- A page counts only when its parent chain runs Codesplosion, then Prospects or Contracts, then the company. Pages outside that chain are ignored, as are archived pages.
- Pages nested under a block (a column or toggle) rather than directly under a page have a `block_id` parent and are not found. The build plan's tree has no such nesting.
- Subject page text reads up to 3 levels of nested blocks and 500 blocks per page.
- Domain matching tries the override file first (the domain or any parent domain listed), then compares the company name, lower-cased with punctuation removed, to each name label of the domain. A Contract wins over a Prospect of the same name.

## Eval

- Bar: schema valid in 90% of calls; brief quote survival 75%, agreement 70%; priority ID pass 100%, agreement 75%. The guidelines fix the first three tests; the schema and agreement numbers are this build's choice.
- Agreement for a brief is the share of expected facts a surviving statement states (any one of a fact's strings, case-insensitive), and a statement that states a forbidden string scores the brief zero. Agreement for a priority is a draft citing any one expected task or meeting.
- A real run logs to a throwaway database, so it does not count toward the weekly budget, and it stops once it has spent `--max-usd` (default $0.75).
- `npm run eval` alone prints the plan and stops. A real run needs `--yes`.

## Eval results

Not run yet. The first real run needs the user's approval because it spends money.
