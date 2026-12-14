# Decisions

Decisions made while building the AI foundation (slice 3a). Eval results are appended below with their date.

## Gateway

- One structured-output request per call through `client.messages.create` with `output_config: { effort, format: zodOutputFormat(schema) }`. The gateway parses the text itself with the task's Zod schema, after the stop reason check, so a refusal or a cut-off answer never reaches a parser. `messages.parse` would parse before the stop reason could be read.
- `thinking` and sampling parameters are never sent. Effort comes from `src/config/models.ts` on every call.
- Refusals fail with outcome `REFUSAL`. There is no fallback (guidelines decision).
- One `AiCall` row per call, written after the quote or ID check so it carries the final outcome and the statement counts. A refused-on-budget call writes a zero-cost row.
- Cost is an integer number of micro-dollars: tokens times the tier's price per million tokens, rounded up. The budget check uses the same arithmetic on the worst case.
- A failed call stores no error text, since SDK errors can carry request details.
- Every path writes its row: a throw while reading the week's spend or the secrets file is `API_ERROR`, and a check that throws is `SCHEMA_FAIL`. A timeout is `API_ERROR` logged at the worst-case cost, because the API may have run and billed the request.
- The SDK gets `baseURL` and `logLevel` from `AI_CALL`, so `ANTHROPIC_BASE_URL` and `ANTHROPIC_LOG` in the environment are never read.
- Concurrent calls (the morning briefs) hold an in-process reservation of their worst case until their row is written. The budget check and the release run under one lock, so two calls can't both pass on the same spend reading. The reservation is per process, which is enough for a single local server.
- No API key in `private/secrets.env` is `AUTH_ERROR`, logged at zero cost, with no request.

## Checks

- The ID check drops invalid citations and keeps the valid ones. A draft with none left is `ID_FAIL`. The saved draft carries only valid citations.
- Every interpolated brief field (meeting title, company, source text) has `<` and `>` escaped as `&lt;` and `&gt;`, and the title and company sit in their own `<meeting>` data block, so no field can close a block or open a fake one (prompt `brief-v2`). Source ids are checked with `SourceId` when the prompt is built.
- The quote check runs on the escaped text the model saw. A quote needs at least `AI_CALL.minQuoteChars` characters and `minQuoteWords` words, must match whole words in the source, and the statement must share a content word (4 or more letters, not a stopword) with it.

## Notion

- Listing uses one paginated `POST /v1/search` (a read) because Notion has no GET that lists pages and the config names the root page by title, not ID. Block text uses `GET /v1/blocks/{id}/children`. Nothing is ever written.
- A page counts only when its parent chain runs Codesplosion, then Prospects or Contracts, then the company. Pages outside that chain are ignored, as are archived pages.
- Pages nested under a block (a column or toggle) rather than directly under a page have a `block_id` parent and are not found. The build plan's tree has no such nesting.
- The root is the one top-level (workspace-parent) page titled Codesplosion. None, or more than one, is an error.
- Search stops after 20 pages of results or on a repeated cursor. Subject page text reads up to 3 levels of nested blocks and 500 blocks per page, and stops on a repeated cursor or on `has_more` with no results. A page cut by any of those comes back with `truncated: true`, so the caller knows its text is incomplete.
- Domain matching tries the override file first (the domain or any parent domain listed), then compares the company name, lower-cased with punctuation removed, to the registrable label only: the label before the public suffix, with two-level suffixes such as co.uk, com.au and co.jp handled. Subdomain labels never match. A Contract wins over a Prospect of the same name.

## Eval

- Bar: schema valid in 90% of calls; brief quote survival 75%, agreement 70%; priority ID pass 100%, agreement 75%. The guidelines fix the first three tests; the schema and agreement numbers are this build's choice.
- Agreement for a brief is the share of expected facts a surviving statement states (any one of a fact's strings, case-insensitive), and a statement that states a forbidden string scores the brief zero. Agreement for a priority is a draft citing any one expected task or meeting.
- A real run logs to a throwaway database, so it does not count toward the weekly budget. Before each call it checks that the spend so far plus that call's worst case stays within `--max-usd` (default $0.75, must be above 0), and a run that stops early appends an "aborted at $X after N calls" line here.
- `npm run eval` alone prints the plan and stops. A real run needs `--yes`.

## Eval results

Not run yet. The first real run needs the user's approval because it spends money.

### Eval run 2026-12-13

Prompts brief-v2 and priority-v1. Models: fast claude-haiku-5-5, balanced claude-sonnet-5-5. Total spend $0.0036.

| Task | Tier | Calls | Schema valid | Quote survival | ID pass | Agreement | Cost per call | Clears the bar |
|---|---|---|---|---|---|---|---|---|
| Brief | fast | 10 | 100% | 100% | n/a | 100% | $0.0003 | yes |
| Priority | fast | 8 | 100% | n/a | 100% | 100% | $0.0001 | yes |

Lowest tier that clears the bar: brief fast, priority fast.
