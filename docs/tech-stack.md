# Tech Stack

Codesplosion Digest is one Next.js app that runs on Liana's machine, stores its records in a local SQLite file and reads each outside account over plain REST. This document fixes what gets installed, which version, where code lives and how it gets built, so no lane makes a technology decision during a slice. Each choice was made for this app's workload, and versions were checked against npm on Dec 12, 2026.

**Runtime:** Node 26, pinned by major version in `.nvmrc` and the `engines` field of `package.json`. The installed 26.0.0 predates the 26 long-term support release, so the app moves to that release when it ships. The dev server binds to 127.0.0.1 only.

## Core

Every version is pinned exactly in `package.json`, with no caret, so a fresh install on either machine produces the same build.

| Package | Version | Why |
|---|---|---|
| Next.js (App Router) and `eslint-config-next` | 16.5.1 | The Today page loads its data on first open, so server components call services directly. Tokens stay on the server, and pages and API routes run as one process |
| React and `react-dom` | 19.3.1 | Ships with Next |
| Prisma, `@prisma/client` and `@prisma/adapter-libsql` | 7.10.1 | The app keeps a few small tables (moods, AI calls, dossier cache, task state, KPI records), and Prisma gives them a typed client and forward-only migrations. npm's `latest` tag for `prisma` points at an 8.0 release candidate, so the stable 7.10.1 is pinned by hand |
| `@libsql/client` | 0.18.0 | The SQLite driver behind the Prisma adapter. One local file, nothing to host |
| Zod | 4.6.7 | The contracts in `src/contracts`, API route validation and the AI output schemas |
| `@anthropic-ai/sdk` | 1.20.0 | Typed responses, the timeout, the single retry and the token counts used for cost logging, all in one gateway. Imported only in `src/lib/ai/` |
| TypeScript | 6.0.3 | npm's `latest` is 7.0, which typescript-eslint and `eslint-config-next` reject. Both accept versions below 6.1 |
| ESLint | 9.39.5 | npm's `latest` is 10, which the React, import and accessibility plugins inside `eslint-config-next` do not yet accept |

Two lighter data layers were considered for the database. Drizzle is still below version 1.0, and Node's built-in `node:sqlite` would mean hand-written types and migrations for every table.

## Small helpers

Each helper replaces code that is easy to get wrong.

| Package | Version | Why it is not hand-written |
|---|---|---|
| `fast-xml-parser` | 5.12.1 | RSS and Atom feeds differ in structure, namespaces and date formats |
| `node-html-parser` | 9.0.20 | Client email arrives mostly as HTML, and the quote check matches against its plain text. Three AI newsletters arrive only by email, and their items come out of HTML. It is small and has no dependencies |
| `playwright` (dev only) | 1.66.0 | The integration gate takes screenshots at desktop and mobile width, and `npm run smoke` clicks through the accordion |

## Deliberately not added

- **`google-auth-library` and `googleapis`:** Calendar, Gmail and Tasks are a handful of REST calls with a bearer token. A token refresh is one POST, and the PKCE and token code in `scripts/google-check-lib.ts` already has tests. Slice 2 moves that code into `src/lib/google/`.
- **`@notionhq/client`:** the app reads pages and blocks with one read-only token, which takes two endpoints over `fetch`.
- **Tailwind:** styling uses the Sproutworks CSS tokens in `globals.css`, a deviation from the conventions approved Dec 10.
- **A fetch or concurrency library:** the app calls each host a few times per refresh. A small helper in `src/lib/fetch.ts` sets the timeout, the user agent and the never-fetch host check.
- **A date library:** business days skip weekends only, in one time zone. `Intl` and one tested helper cover roll-forward and work hours. Node 26 does not yet ship `Temporal`.
- **A test framework:** Node's built-in `node --test` runs TypeScript directly.
- **State management and component libraries:** React state and a dozen components cover the app.

## Structure

The tree below shows where code lives and which lane owns it. A lane never writes outside its own directories, and only the main session changes contracts.

```
src/app/                pages: today, ai, healthcare, home-design (UI lane)
src/app/api/            routes; Zod validation is the contract (data lane)
src/components/         display only; ESLint blocks fetch, Prisma and SDK imports (UI lane)
src/services/           calendar, gmail, tasks, notion, dossier, feeds, weather,
                        quote, horoscope, mood, pulse, shutdown (data lane)
src/lib/db.ts           one Prisma client, cached on globalThis in dev
src/lib/ai/             the AI gateway; the only importer of @anthropic-ai/sdk
src/lib/google/         OAuth refresh and the two-account token lookup
src/lib/fetch.ts        timeout, user agent, never-fetch hosts
src/contracts/          Zod types shared by routes, services and components (main session)
src/config/             work hours, accordion rules, news sources, models, budget,
                        read limits, Pulse thresholds (main session)
prisma/                 schema and forward-only migrations (main session)
scripts/                setup, access checks, import, pack:private, eval, smoke
test/fixtures/          invented clients, people, meetings, mail and feeds
private/                secrets, personal data, handoff (gitignored)
```

## Conventions

- Each service exports plain functions, not classes.
- Routes stay thin: parse with Zod, call one service, return the result.
- Components receive data as props and never fetch.
- Every business rule (work hours, read limits, thresholds, budget) lives in `src/config`.
- Migrations are forward-only and never edited.
- Secrets live only in `private/secrets.env`, written by `npm run setup:secrets`. The app reads that file at startup and keeps no `.env` in the repo.
- Fixtures use invented clients, people and email addresses.

## Commands

The commands below exist today. Slice 1 adds `dev`, `build`, `lint`, `typecheck`, `smoke`, `import:mood` and `pack:private`, and folds lint and typecheck into `verify`. Slice 2 adds `smoke:live`, and slice 3 adds `eval`.

`npm run verify` · `npm test` · `npm run check:secrets` · `npm run setup:secrets` · `npm run check:google` · `npm run hooks`
