# Codesplosion Digest: Product Requirements

## Module A: Executive Summary and Problem Statement

Locked Dec 10, 2026. Amended Dec 13: dossiers link to the company's notes and no longer list open items.

### Executive Summary

Codesplosion Digest is a single-user daily workspace for a solo AI product engineering consultant. It opens each morning on personal context, prepares the consultant for each meeting from facts in their own accounts, tracks the day's tasks, and closes the day with a record of what shipped and a priority for tomorrow. Three newsletter pages keep the consultant current on AI, healthcare, and home and design. The app runs on the consultant's own machine and reads from accounts the consultant already uses.

### Problem Statement

A solo consultant handles sales, delivery and their own operations alone, and each part of the day depends on information spread across a calendar, an inbox, a task list, a notes workspace and many news sources. Preparing for one meeting takes several steps: open the calendar event, search the inbox for each attendee, find the company's notes, scan them for unfinished action items, then check the company's website and recent news. On a day with several meetings, preparation either takes over the morning or gets skipped. A skipped preparation sends the consultant into a client or prospect call without the commitments made in the last conversation.

The end of the day has the same gap. Unfinished tasks stay on today's date until each one is moved by hand, nothing records what shipped, and the next morning starts without a chosen priority. AI spend and coding-session size show up only in separate consoles, so overruns come to light after the money is spent. Staying current costs time too, because industry newsletters land in the working inbox and public feeds have to be visited one at a time.

### How the Product Solves It

The Digest collects these facts with code and lays them out in the order the day runs: personal context, the top priority, meeting dossiers, the day's tasks, an account pulse, and shutdown. A dossier is the one-screen preparation for a single meeting. It shows the attendees, recent email threads with them, the company's stage, website and news, and a link to the company's notes. AI writes a short brief for each dossier and drafts tomorrow's priority, and code checks every statement against its source before it is shown. Everything else is plain code. The app never sends mail or edits notes, and its only writes check tasks off or uncheck them and move unfinished tasks to the next business day.

## Module B: Business Opportunity and KPIs

Locked Dec 10, 2026. Amended Dec 13: the open-items KPI is removed, because follow-ups from notes duplicate Today's tasks.

### Business Opportunity

A solo consultant sells hours, and every hour spent gathering context is an hour nobody pays for. Meeting preparation, end-of-day admin and keeping up with each client's industry are unbilled work that grows with every new client and prospect. The Digest turns that preparation into reading: the facts are collected before the day starts, so the consultant's time goes to the meeting itself. The Digest also keeps its own AI cost under a fixed weekly cap, so the tool never costs more than the time it saves.

### Operational KPIs

These measure whether the consultant's day runs the way Module C describes. The app counts most of them from its own records. Prep time is the exception: the consultant estimates it in the first week, before dossiers exist, to set the baseline.

| KPI | Baseline | Target | Measured by |
|---|---|---|---|
| Meetings with another attendee that have a dossier ready by the meeting start | None today | Every such meeting | App records |
| Minutes spent preparing for one meeting | Consultant's estimate in week one | 5 minutes or less | Consultant's estimate after four weeks |
| Workdays that end with shutdown completed | None today | 4 of 5 workdays | App records |
| Mornings that open on a priority chosen the night before | None today | 4 of 5 workdays | App records |

### Platform Health KPIs

These measure whether the Digest itself is working, so a broken source or a costly model shows up before it affects the day.

| KPI | Target | Measured by |
|---|---|---|
| Weekly AI spend | At or under $1.50 | App's call log |
| Brief statements dropped for failing the quote check | 1 in 4 or fewer | App's call log and evals |
| Drafted priorities that cite a real task or meeting | All of them | ID check |
| Morning refresh time, from opening the app to a full Today page | Under 60 seconds | App records |
| News sources that published within the last 30 days | Every source, with a stale source flagged on its page | Source check at refresh |

## Module C: User Persona and Goals

Locked Dec 10, 2026. Amended Dec 13: commitments are recalled by the brief, not listed as open items.

### The Consultant

The Digest has one user: a solo consultant who runs an AI product engineering practice without staff, so selling, delivery and administration all fall to one person. The consultant works weekdays from 8:30 AM to 4:30 PM and serves clients and prospects across industries, currently including healthcare and home design. A typical week mixes client working sessions, prospect calls and long building sessions with an AI coding assistant. Each client's industry brings its own reading, so the consultant follows AI news, healthcare news and home design news side by side.

The consultant's notes workspace has a page for each company and a page for each subject under it, with action items written as checkboxes. A company's page sits under Prospects until it signs, then moves to Contracts. Tasks live in a task list with due dates. News arrives as newsletters by mail and through public feeds.

Each morning starts with a short personal routine: the weather, a quote, a horoscope and a mood check-in. A second mood check-in comes in the evening. The consultant keeps a long-running mood history and fills in days they missed.

### Goals

Each goal answers one part of the problem stated in Module A.

| Goal | Success looks like |
|---|---|
| Walk into every meeting prepared | Each meeting's dossier is ready after the morning refresh, and the consultant reads it in the minutes before the call |
| Keep commitments from earlier conversations | The dossier brief recalls what was said in the last email and notes |
| End the day cleanly | Shutdown fits on one screen: what shipped is recorded, unfinished tasks move in one click, and tomorrow's priority is set |
| Start each day on one priority | The morning opens on the priority chosen the night before |
| See AI spend before it overruns | Weekly AI spend and the largest coding sessions show on the Today page |
| Stay current in each client's industry | AI, healthcare and home design news each read on their own page, and each item links to its original |
| Keep the personal routine beside the work | The check-ins and the mood history sit above the day's work |

## Module D: Requirements and Out of Scope

Locked Dec 10, 2026. Amended Dec 13: the Today page is a day itinerary (meetings and shutdown in time order, with an all-day column for the priority, tasks and Pulse) in place of an accordion stack; the open-items row is removed; the brief is a plain summary whose statements still pass the quote check. Amended Dec 13 (waves): slices 3 and 4 split into 3a/3b and 4a/4b, and today's tasks include overdue and undated ones.

Requirements are grouped by the screen or section they belong to. Each row says what the consultant can do or see and why, and the Stage column gives the build slice that delivers it.

### App-wide

| Requirement | Rationale | Stage |
|---|---|---|
| The user shall open the app to a fresh refresh of every section and refresh any section on demand | The day starts on current data, with no background schedule running | 1 |
| The user shall see each section's last refresh time and a plain message naming any source that failed | A failed source is visible, never silently empty | 1 |
| The user shall see every collected fact even when an AI step fails or the weekly AI cap is reached | The facts are the value, and AI only condenses them | 3b |
| The app shall record each day's refresh time, shutdown completion, morning priority and dossier readiness | The Module B KPIs are counted from these records | 1–3b |

### Context banner

| Requirement | Rationale | Stage |
|---|---|---|
| The user shall see today's weather for their location, or for a set city when location is unavailable | Weather shapes the day's plans | 1 |
| The user shall see a quote of the day with its author | Part of the morning routine | 1 |
| The user shall see the opening sentences of the daily horoscope, credited, with a link to the full reading | Part of the morning routine, within the source's terms | 1 |
| The user shall record a morning mood and an evening mood on a six-point scale | The check-ins anchor the routine | 1 |
| The user shall see mood over time and back-fill or edit any past day | A missed day doesn't break the history | 1 |
| The user shall keep the mood history from their previous app | The history stays continuous | 1 |

### Top priority

| Requirement | Rationale | Stage |
|---|---|---|
| The user shall see the priority chosen the night before at the top of the all-day column, and edit it | The day starts on one decision | 2 |

### Pre-meeting dossiers

| Requirement | Rationale | Stage |
|---|---|---|
| The user shall see a dossier for each of today's meetings with at least one other attendee, and calendar entries with no other attendee stay out of the section | A meeting is a conversation with someone, and every one gets prepared | 3b |
| The user shall see each meeting's attendees and their last 5 email threads by subject, date and opening line, each linked | Recent history with each person is on one screen | 3b |
| The user shall see the attendees' company, whether it is a prospect or a contract, its website's own description, its recent news and a link to its notes page | The consultant knows where the relationship stands and can open the notes in one click | 3b |
| The user shall see a brief of 2 to 4 statements that summarizes the meeting's facts | A quick read before the call; the email and notes are one click away | 3b |
| The user shall never see a brief statement whose quote is missing from its source | The brief stays faithful to the consultant's own records | 3a, 3b |
| The user shall see "Couldn't write the brief" when a brief fails, with every fact still shown | A failure costs only the summary | 3b |
| The user shall see every dossier open on refresh, see each one collapse when its meeting ends, and open or collapse any dossier by hand | The page follows the day | 3b |

### Today's tasks

| Requirement | Rationale | Stage |
|---|---|---|
| The user shall see today's tasks, including overdue and undated ones, and check one off, which marks it complete in the task list | The day's work is tracked in one place | 2 |
| The user shall see only unfinished tasks, from every task list named for a month and year | Finished work leaves the list and shows in what shipped | 2 |
| The user shall undo a task checked off by mistake, which marks it not done in the task list | A mis-click is undone where it happened | 2 |
| The user shall see today's tasks in the all-day column beside the meetings | Tasks last all day, so they stay in view | 2 |

### Pulse

| Requirement | Rationale | Stage |
|---|---|---|
| The user shall see AI usage and cost this week, by tier, against the weekly cap | Overruns show up before they happen | 5 |
| The user shall see this week's coding sessions past 150K and 200K tokens, the largest session, and tokens by project and day | Session size shows up next to spend | 5 |
| The user shall see recent code activity | Delivery is visible at a glance | 5 |
| The user shall see Pulse as one compact card in the all-day column | Pulse is checked, not read | 5 |

### Shutdown

| Requirement | Rationale | Stage |
|---|---|---|
| The user shall see what shipped today, from completed tasks and code commits, and add a line of their own | The day leaves a record | 2 |
| The user shall move every unfinished task to the next business day in one click | Roll-forward replaces moving tasks one at a time | 2 |
| The user shall type tomorrow's priority, or edit and accept a drafted one that cites a real task or meeting | Tomorrow starts decided, on real work | 2, draft 3b |
| The user shall see shutdown open at 4:30 PM and shut down early at any time | The day ends on schedule or sooner | 2 |

### Newsletter pages

| Requirement | Rationale | Stage |
|---|---|---|
| The user shall read three pages: AI, Healthcare, and Home & Design | Each client's industry has its own reading | 4a |
| The user shall see each item's own title and summary, or a newsletter's subject, sender and opening lines, linked to the original | Items appear as their publishers wrote them | 4a, 4b |
| The user shall see items only from sources the app reads in full, a feed or a newsletter in the inbox | Every entry carries its own title and summary, so the page reads without opening another site | 4a, 4b |
| The user shall see a flag on any source with nothing published in 30 days | A dead feed gets noticed | 4a |

### Out of scope

- Follow-up nudges and proposal tracking
- Unread badges
- AI picking, ranking or summarizing news
- Sending or drafting email
- Writing to the notes workspace
- Anything that touches LinkedIn
- Scheduled background refreshes
- A chat interface
- A KPI dashboard (the records feed the Module B review only)
- Editing company-to-domain matches inside the app
- Multiple users and hosting
