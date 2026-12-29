# AI Guidelines

The Digest uses AI for two short writing jobs: a brief before each meeting and a draft of tomorrow's priority at shutdown. Both work only from facts the app has already collected, and code checks every output before the user sees it. Everything else in the app, including every news page, is plain code. This document fixes how those two calls are built, checked, paid for and measured.

## Principle

A model call is one request and one response, with no tools, no loop and no follow-up call. The gateway in `src/lib/ai/` is the only module that imports `@anthropic-ai/sdk`, and an ESLint rule rejects the import anywhere else. A new AI task needs an entry in `src/config/models.ts`, a line in this document and an eval set before it ships.

## Tasks

The table below holds each task's settings. The tier starts at `fast` for both tasks, and only an eval result moves it.

| | Dossier brief | Tomorrow's priority |
|---|---|---|
| Trigger | Morning refresh, once per meeting with another attendee. Reruns when that meeting's facts change | Opening the Shutdown section, once per day |
| Tier | `fast` | `fast` |
| Effort | `low`, set explicitly | `low`, set explicitly |
| Input | The meeting's subject pages edited in the last 60 days and its last 5 email threads, as plain text | Open task IDs and titles, tomorrow's meeting IDs and titles, today's shipped lines |
| Output (Zod) | 2 to 4 statements, each with `text`, `quote` and `sourceId` | `text` and a list of `{ kind: "task" \| "meeting", id }` citations |
| `max_tokens` | 4,000 | 2,000 |
| Stored | One brief per meeting, keyed by a hash of its inputs | One draft per day |

`max_tokens` leaves room for the model's built-in thinking, which counts against the limit, while the prompt sets the output length. Sampling parameters (`temperature`, `top_p`, `top_k`) are never sent, since current API versions reject them. Effort is always sent, because the default differs by model.

## Tiers and models

Every task names a tier, and the gateway resolves the tier through `src/config/models.ts` at call time. That file is the only place a model ID or price appears. App tasks may use only `fast` or `balanced`, and a test fails if any task is set to `deep`. When a model or price changes, the tier map changes, `npm run eval` runs, and the result goes in `DECISIONS.md` before the change ships.

## Prompts

Prompts are frozen constants in `src/lib/ai/prompts/`, each with a version string that is recorded on every call. A prompt changes only with a new version and a rerun of its eval. Instructions come first, and the collected text follows in delimited blocks, one per source, each labeled with its `sourceId`. Prompt caching is not used: each system prompt is shorter than the minimum prefix the API caches, and no two calls share the same facts.

## Context assembly

Code assembles every input, and a model never selects or summarizes its own context. Email bodies and Notion blocks become plain text through `node-html-parser` and the Notion block reader, with quoted replies and signatures removed. The read limits (60 days, 5 threads) live in `src/config`. When the assembled input would push the call's worst-case cost past the remaining weekly budget, the call is refused. Input is never truncated to fit.

## What AI is never allowed to do

- Pick, rank or summarize news.
- State a fact that does not come from the user's own email, notes, tasks or meetings.
- Call tools, fetch URLs, read the database or write anywhere.
- Send, draft or reply to email.
- Run unattended in a loop or trigger another call.
- Save a priority the user has not accepted.

## Verification gates

The gateway runs these checks in order after every response, and the first failure ends the call.

1. **Stop reason.** `max_tokens` or `refusal` is a failure, and nothing is parsed.
2. **Schema.** The response is parsed with the task's Zod schema through the SDK's structured output support. A parse failure is a failure, with no second request.
3. **Quote check (brief).** Each statement's `quote` must appear in the source named by its `sourceId`, after both sides have whitespace and curly quotes normalized. A quote shorter than 20 characters or 4 words is dropped, and the statement must share content words with its quote, so an instruction hidden in an email can't pass off invented text with a quote of "the". A statement that fails is dropped. A brief with no surviving statement is a failure.
4. **ID check (priority).** Each citation must name a task or meeting that was in the input. A draft with no valid citation is a failure.

Each surviving brief statement links to its source email or subject page.

## Error-handling contract

Facts never wait on AI. The dossier renders its facts first and the brief fills in when it arrives, so a slow or failed call changes only the brief. The table below lists every failure and what the user sees.

| Failure | Retry | The user sees |
|---|---|---|
| Network error, 429 or 5xx | The SDK retries once (`maxRetries: 1`) with a 30-second timeout | Brief: "Couldn't write the brief." Priority: an empty field to type |
| Invalid API key (401) | None | The same messages. Every non-AI section works as usual |
| Refusal, schema, quote or ID failure | None | The same messages |
| Weekly budget reached | None | Brief: "Weekly AI budget reached. Briefs return Monday." Priority: an empty field to type |

Briefs for the morning's meetings run concurrently, so the 60-second morning refresh target holds with several meetings on the calendar.

## Budget and logging

The weekly budget is $1.50, set in `src/config`, and resets at midnight Monday local time so the reset date is always the same day. Before each call, the gateway estimates the worst case from the input length (one token per two characters, conservative for emoji, CJK and base64 in email) plus `max_tokens`, at the tier's prices, and refuses the call if that would exceed the remaining budget. Every call writes an `AiCall` row with the task, tier, model, effort, prompt version, input hash, input and output tokens, cost, latency and outcome. The Pulse card reads spend by tier from these rows, and the Platform Health KPIs read the quote-check drop rate and the ID-check pass rate from them.

## Human-in-the-loop

The brief is a reading aid. It sits beside the facts it quotes, and each statement links to its source, so the user can check any line in one click. The priority is always a draft: the user edits or accepts it before it is saved, and a rejected or empty draft leaves the field open to type. Nothing an AI call produces leaves the app.

## Evals

`npm run eval` runs each task against invented fixtures in `test/fixtures/eval/`: about 10 meeting histories for the brief and about 8 shutdown days for the priority, each with hand-written expected answers. It scores schema validity, quote-check pass rate, ID-check pass rate, agreement with the expected answers and cost per call, for each tier. A task moves from `fast` to `balanced` only when `fast` fails the bar: at least 3 in 4 brief statements surviving the quote check, every priority passing the ID check, and agreement with the expected answers. The numeric bar (set Dec 13, slice 3a): at least 90% schema-valid answers, brief agreement of 70% and priority agreement of 75%; changing it is recorded in `DECISIONS.md`. The result and its date go in `DECISIONS.md`. Evals call the real API, so each run is started by hand.

## AI strategies

- **Applies:** structured output, inference policies (the never-list), persistent state (`AiCall`, stored briefs and drafts), tiered routing through the tier map, and continuous evaluation.
- **Not in v1:** orchestration, multi-agent work, reflection loops and context pruning. Each task is one call over a small, fixed input.
- **Refusal fallback:** left out. A refused brief costs only the summary, and the facts stay on screen.
