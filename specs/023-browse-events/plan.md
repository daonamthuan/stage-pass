# Implementation Plan: US-23 Browse upcoming events

**Branch**: `feature/023` | **Date**: 2026-12-25 | **Spec**: [spec.md](spec.md)

## Summary

A new module `events` with the table `events` and two public operations: `GET /events` lists what is coming up, page by page, and `GET /events/{eventId}` returns one published event. A page continues after the last event of the page before, by its start time and ID, so nothing is repeated or skipped. The story only reads; TASK-025 writes the first event.

## Technical Context

**Language/Version**: TypeScript 6.0 on Node.js 26

**Primary Dependencies**: NestJS 12.6, Prisma 7.10, Zod 4. Nothing new.

**Storage**: PostgreSQL 18. New table `events`, two enum types and one index.

**Testing**: Jest 30, Supertest 7, Testcontainers 12

**Constraints**: no cache and no rate limit before Phase 2 (Complexity Tracking).

**Scale/Scope**: about 18 files and 500 added lines, about 130 of them for the contract, 170 for code and 200 for tests. That is inside the size guide of 30 files and 800 lines.

## Constitution Check

| Principle                           | Result | Why                                                                                                                           |
| ----------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------- |
| I. Spec first                       | ✅     | No code before gate 1. The design of Phase 1 is approved.                                                                     |
| II. Contract-first                  | ✅     | Both operations go into the shared contract first, and the answers are tied to the generated types.                           |
| III. Every AC is tested             | ✅     | See "Tests".                                                                                                                  |
| IV. Correctness before performance  | ✅     | No seat is sold here. The index serves the order that FR-004 asks for.                                                        |
| V. Evolve in stages                 | ✅     | A module of the monolith, on Postgres only. Its boundary is where Phase 5 splits (ADR 0009).                                  |
| VI. Explicit state machines         | ✅     | The two states of an event exist, but nothing changes them yet. TASK-027 brings the transition.                               |
| VII. Reliable messaging             | –      | None in this story.                                                                                                           |
| VIII. Observability is part of done | ⚠️     | Every request has its line with the correlation ID. No traces or metrics yet: see Complexity Tracking.                        |
| IX. Simplicity                      | ✅     | No search, no filter, no total number of pages.                                                                               |
| Security                            | ⚠️     | Every parameter is checked, and drafts look like events that do not exist. Two public operations without a rate limit: below. |

### Complexity Tracking

| Deviation                                                                          | Why                                                                                                                                                              | Simpler alternative rejected because                                                                  |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| SEC-API-001: public operations without a rate limit                                | The rule asks for limits through Redis, which arrives in Phase 2. Until Phase 8 nothing is deployed publicly, and one page is at most 100 rows found by an index | A limit in memory would need a technology that is not in the tech stack, and Phase 2 would replace it |
| Principle VIII: no traces or metrics, only structured logs with the correlation ID | The roadmap brings OpenTelemetry, Prometheus and Grafana in Phase 7, as in features 006 to 008                                                                   | Adding them now would bring in technology ahead of its phase (Principle V)                            |

## Design

### Table `events`

```prisma
enum EventStatus {
  draft
  published

  @@map("event_status")
}

enum SellingMode {
  by_seat
  by_section

  @@map("selling_mode")
}

model Event {
  id               String      @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  organizerId      String      @map("organizer_id") @db.Uuid
  name             String
  venue            String
  startsAt         DateTime    @map("starts_at") @db.Timestamptz(3)
  status           EventStatus @default(draft)
  sellingMode      SellingMode @map("selling_mode")
  maxSeatsPerOrder Int         @map("max_seats_per_order")

  @@index([status, startsAt, id])
  @@map("events")
}
```

- **The whole table comes now**, although this story never shows the organizer and never writes a row. Otherwise TASK-024 and TASK-025, which can run side by side, would both change it.
- **`organizer_id` has no foreign key.** Accounts and events are different modules, and Phase 5 puts them into different databases (ADR 0009).
- **The start time has milliseconds, not microseconds.** A date in JavaScript has no more, so the start time in a cursor is exactly the one in the table. With microseconds, a page could skip or repeat an event. TASK-030 needs the same for its orders.
- **The database refuses an event that allows fewer than 1 or more than 10 seats per order.** The contract promises that range, and until TASK-025 every row is written with SQL, past any check of the API. The Prisma schema cannot express a `CHECK`, so it is added to the migration by hand.
- **No times of creation or change.** Nothing reads them. TASK-025 can add them together with the first event.

### Pages

- The answer is `{ "items": […], "nextCursor": "…" }`; `nextCursor` is `null` on the last page. To know whether there is another page, the query asks for one event more than the page holds.
- **The cursor is the start time and the ID of the last event of the page**, in base64url. The next page is everything after that pair, in the order of FR-004. It does not depend on the event still being there, and a page deep in the list costs as much as the first, because the index leads straight to it.
- **It is not signed.** Someone who builds their own only chooses where a page starts. Drafts and past events stay hidden, because every query asks for published and upcoming events again.
- **A cursor in the past counts as none**: everything upcoming comes after it. That is also why a cursor with a start time that Postgres cannot store, such as the year 0, never reaches the database.
- A text that the API would not have written itself gets the 400 of AC-23.4: the decoded time and ID have to give the same text again.

Rejected: **`OFFSET`** repeats or skips events when the list changes in between, and reads everything before the page. **The cursor of Prisma** looks up the row that the cursor names, so it breaks when that row is gone.

`limit` is checked as a text of digits before it becomes a number, because `z.coerce.number()` would also accept `0x10` and `1e1`.

`limit` and `cursor` are shared parts of the contract, because the list of orders (TASK-030) uses the same rules. The code for the cursor stays in `events` until then.

### One event

`GET /events/{eventId}` asks the database for a published event with this ID. A draft and an unknown ID both find nothing and get the same `NotFoundException` (AC-23.6). The status is part of the query, so no code has to remember to compare it.

### The module

`EventsModule` exports nothing yet. TASK-024 is the first to need something from it, and exports `EventsService`, never the repository. [ADR 0009](../../docs/adr/0009-module-boundaries.md) records this rule and the one about foreign keys.

## Contract

[contracts/openapi.yaml](contracts/openapi.yaml) adds the two operations, the schemas `PublishedEvent`, `EventPage` and `SellingMode`, the parameters `Limit` and `Cursor`, and the shared answers `InvalidParameters` and `NotFound`.

- **`PublishedEvent`, not `Event`**: the name says that a draft never has this form, and `Event` is already a global type in JavaScript.
- `BadRequest`, the 400 of the operations with a body, does not fit here: it speaks of JSON and compression.

## What was checked, and what was not

On a throwaway copy of `main`:

| Question                                         | Result                                                            |
| ------------------------------------------------ | ----------------------------------------------------------------- |
| Does the model give the expected migration?      | Yes: two types, one table and the index on status, start time, ID |
| Does the migration apply to a database of today? | Yes, on Postgres 18 after the two migrations that are on `main`   |

**Not measured before the approval**: going through a long list (SC-003), unusual cursors, and the contract check with the two new operations. They are the first things to run once the code exists. If one of them forces a change of the contract or the table, that change needs a new approval.

The contract check runs against an empty table. It reaches the 200 of the list, but for one event only the 400 and the 404. TASK-034 gives it an event to find.

## Tests

| AC      | Test                                                                         | What it does                                                                                                                                                                                                                                                         |
| ------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-23.1 | `test/events/browse-events.int-spec.ts`                                      | Events inserted in another order than their start times, one for each way of selling: exactly the six fields, the earliest first, times in UTC, without a token. The database refuses events with 0 and 11 seats per order                                           |
| AC-23.2 | `test/events/browse-events.int-spec.ts`                                      | A draft that is upcoming and a published event that started a second ago are not in the list                                                                                                                                                                         |
| AC-23.3 | `test/events/browse-events.int-spec.ts`, `src/events/events.schemas.spec.ts` | Seven events, four of them at the same moment: with every page size from 1 to 7, the pages together are the whole list (SC-001). An event published before the current page changes nothing for the pages after it. Unit: 20 by default, 1 and 100 are accepted      |
| AC-23.4 | `test/events/browse-events.int-spec.ts`, `src/events/event-cursor.spec.ts`   | Page sizes 0, 101, 1.5 and a word, a cursor that is no cursor, an unknown parameter, and all of them at once: each is named and none repeated. Unit: a cursor keeps its time and ID; texts that are not base64url, lack a part, or hold no time or no ID are refused |
| AC-23.5 | `test/events/browse-events.int-spec.ts`                                      | The same six fields as in the list, before and after the start                                                                                                                                                                                                       |
| AC-23.6 | `test/events/browse-events.int-spec.ts`                                      | A draft and an unknown ID: the same 404 without the correlation ID. `abc` as an ID: 400. The last test of the file searches every answer for the names of the drafts and the IDs of the organizers (SC-002)                                                          |

- Every error goes through `expectProblem` of feature 006.
- The events are put into the database by the test, as the design says, with one helper in `test/support/events.ts` that later stories use too.
- **SC-003 is measured once, by hand**: 10,000 events, at most 10 at the same moment, and the rows that the query plan reports for the first and the last page of 100. The result goes into the pull request. A test for it would depend on the machine.

## Project Structure

```text
packages/contracts/openapi.yaml                # + GET /events, GET /events/{eventId}
apps/api/prisma/
├── schema.prisma                              # + Event, EventStatus, SellingMode
└── migrations/<timestamp>_events/
apps/api/src/
├── app.module.ts                              # + EventsModule
└── events/
    ├── events.module.ts
    ├── events.controller.ts
    ├── events.schemas.ts                      # the parameters, + .spec.ts
    ├── event-cursor.ts                        # + .spec.ts
    ├── events.service.ts                      # pages, and the 404
    ├── events.repository.ts                   # the two queries
    └── published-event.ts                     # from a row to the answer
apps/api/test/
├── support/events.ts                          # puts events into the database
└── events/browse-events.int-spec.ts
docs/adr/0009-module-boundaries.md
```

## Risks

- **"See your own account" (TASK-009) closes every operation that is not marked public**, and may be merged first. Whoever merges second marks these two with `@Public()` and adds them to the list of approved public operations. The check of TASK-009 fails until then, so it cannot be forgotten. The contract already says that both are public.
- **Migrations**: no other open story brings one now. If that changes, whoever merges second gives theirs a newer timestamp (design, §7).
- **Names and venues have no limit of length here.** Nothing but a test writes them yet; TASK-025 sets the limits together with the first operation that takes them from a user. It also has to refuse a start time after the year 9999, which a cursor cannot hold.
