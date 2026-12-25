# Implementation Plan: US-24 See the seat map of an event

**Branch**: `feature/024` | **Date**: 2026-12-26 | **Spec**: [spec.md](spec.md)

## Summary

A new module `seats` with the tables `sections` and `seats` and one public operation, `GET /events/{eventId}/seats`. It asks `events` for the published event, which also gives the 404 for a draft, and then reads its own tables: sections with all their seats if the event is sold by seat, and sections with one yes or no if it is sold by section. A standing place is a seat without a row and a number. The story only reads; TASK-029 writes the first section.

## Technical Context

**Language/Version**: TypeScript 6.0 on Node.js 26

**Primary Dependencies**: NestJS 12.6, Prisma 7.10, Zod 4. Nothing new.

**Storage**: PostgreSQL 18. New tables `sections` and `seats`, two enum types, one foreign key between them, and one index besides the unique ones.

**Testing**: Jest 30, Supertest 7, Testcontainers 12

**Constraints**: no cache and no rate limit before Phase 2 (Complexity Tracking).

**Scale/Scope**: about 15 files and 530 added lines, about 130 of them for the contract, 180 for code and the migration, and 220 for tests. That is inside the size guide of 30 files and 800 lines.

## Constitution Check

Checked against version 2.3.0, which this story proposes in [ADR 0010](../../docs/adr/0010-standing-and-seated-sections.md).

| Principle                           | Result | Why                                                                                                                                             |
| ----------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| I. Spec first                       | ✅     | No code before gate 1. The change of the design and the constitution is part of this spec and has its ADR.                                      |
| II. Contract-first                  | ✅     | The operation goes into the shared contract first, and the answers are tied to the generated types.                                             |
| III. Every AC is tested             | ✅     | See "Tests".                                                                                                                                    |
| IV. Correctness before performance  | ✅     | No seat is sold here. Standing places are rows like seats and will be locked like them, so there is only one guarantee to prove.                |
| V. Evolve in stages                 | ✅     | A module of the monolith, on Postgres only. No foreign key to `events` (ADR 0009).                                                              |
| VI. Explicit state machines         | ✅     | The two states of a seat exist, but nothing changes them yet. TASK-026 brings the first transition.                                             |
| VII. Reliable messaging             | –      | None in this story.                                                                                                                             |
| VIII. Observability is part of done | ⚠️     | Every request has its line with the correlation ID. No traces or metrics yet: see Complexity Tracking.                                          |
| IX. Simplicity                      | ✅     | One operation, no paging, no filter.                                                                                                            |
| Security                            | ⚠️     | The ID is checked, drafts look like events that do not exist, and no answer names a customer. One public operation without a rate limit: below. |

### Complexity Tracking

| Deviation                                                                          | Why                                                                                                                                                                                                                       | Simpler alternative rejected because                                                                  |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| SEC-API-001: a public operation without a rate limit                               | The rule asks for limits through Redis, which arrives in Phase 2 together with the cache. One answer can have 0.5 MB, more than any other so far, so this one needs both most. Until Phase 8 nothing is deployed publicly | A limit in memory would need a technology that is not in the tech stack, and Phase 2 would replace it |
| Principle VIII: no traces or metrics, only structured logs with the correlation ID | The roadmap brings OpenTelemetry, Prometheus and Grafana in Phase 7, as in feature 023                                                                                                                                    | Adding them now would bring in technology ahead of its phase (Principle V)                            |

## Design

### Tables `sections` and `seats`

```prisma
enum SeatingType {
  seated
  standing

  @@map("seating_type")
}

enum SeatStatus {
  available
  held

  @@map("seat_status")
}

model Section {
  id          String      @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  eventId     String      @map("event_id") @db.Uuid
  name        String
  price       Int
  seatingType SeatingType @map("seating_type")
  seats       Seat[]

  @@unique([eventId, name])
  @@map("sections")
}

model Seat {
  id          String     @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  sectionId   String     @map("section_id") @db.Uuid
  row         String?
  rowPosition Int?       @map("row_position")
  number      Int?
  status      SeatStatus @default(available)
  section     Section    @relation(fields: [sectionId], references: [id], onDelete: Restrict)

  @@unique([sectionId, row, number])
  @@index([sectionId, status, rowPosition, number])
  @@map("seats")
}
```

- **A standing place is a row with these three columns empty.** The unique index does not compare empty values, so a section can have any number of them. [ADR 0010](../../docs/adr/0010-standing-and-seated-sections.md) has the reasons and the alternatives.
- **`event_id` has no foreign key**, because events and seats end up in different databases in Phase 5 (ADR 0009). Between seats and their section there is one.
- **The migration is what Prisma generates, unchanged** ([DB-MIG-001](../../docs/coding-standards.md#db-mig-001-migrations-are-generated-by-prisma)). Prisma cannot express a `CHECK`, so the database accepts a price below 1, a row position or a number below 1, and a seat with only some of row, row position and number. TASK-029, the only story that writes these rows, refuses all of them. Until then the rows come from tests and from SQL that someone types.
- **The unique index on the event and the name** also finds the sections of an event.
- **The index has the order in which TASK-035 will pick seats** (design, §4). This story needs it too, to find the first free seat of a section: see "Reading".
- **The database does not know that a standing section must not have numbered seats**, or that an event sold by seat must not have standing sections. The first would need the type copied into every seat, and the second crosses the line to `events`. TASK-029, the only story that writes these rows, refuses both.
- The seating type has no default: whoever adds a section has to say it.

### Reading

`SeatsService` has two functions:

- **`getSeatMap(eventId)`** is the public operation. It asks `EventsService.getPublished`, which throws the `NotFoundException` for a draft and for an unknown ID (AC-24.5), and then returns the sections of that event.
- **`listSections({ id, sellingMode })`** does the reading, for `getSeatMap` and for other modules. It does not ask whether the event is published: a module that passes a draft has to know that its caller may see it (AC-24.6). TASK-031 is the first to need this.

The way of selling decides between two questions to the database:

- **By seat**: all sections with all their seats, through Prisma's query API, sorted by row position and number. `available` is computed from the seats in the answer, so the two can never contradict each other.
- **By section**: one tagged `$queryRaw` that returns each section with `(SELECT true FROM seats WHERE section_id = sections.id AND status = 'available' ORDER BY row_position, number LIMIT 1) IS TRUE`. The seats never leave the database, so none can slip into an answer (FR-003).

Rejected for the second question: **`EXISTS`**, because without an order Postgres may read the whole table instead of the index. It did so for a section that had just sold out, on every request until its statistics were renewed; **`include` with `take: 1`**, because Prisma 7.10 sends no `LIMIT` and loads every free seat of the section; **counting** the free seats, because it reads all of them.

A seat without a row in an event sold by seat can only come from rows that TASK-029 refuses. The answer cannot show it, so it is an error in the data and becomes a 500, not a seat that silently disappears.

### The module

`SeatsModule` imports `EventsModule`, which now exports `EventsService`, and exports `SeatsService` for `booking` and `layouts`. The controller has the path `events/:eventId/seats` and is marked `@Public()`. It checks the ID with its own small schema, because the one in `events` belongs to a module that Phase 5 puts into another service. The schema uses `z.guid()`, as in TASK-023: `z.uuid()` refuses IDs that Postgres accepts.

## Contract

[contracts/openapi.yaml](contracts/openapi.yaml) adds the operation `getSeatMap`, the tag `seats` and the schemas `SeatMap`, `SeatMapSection`, `SeatMapSeat`, `SeatingType`, `SeatStatus` and `Money`. It reuses the shared answers `InvalidParameters` and `NotFound`. Two descriptions of TASK-023 now mention standing places; their form does not change.

- **`SeatMapSection` and `SeatMapSeat`, not `Section` and `Seat`**: they are what a visitor may see, and the generated Prisma types already have the short names.
- **`seats` is missing in an event sold by section**, not empty. An empty list would read as "this section has no seats".
- **A price is an amount with its currency** (design, §8). Orders will use the same `Money`.
- **Clients treat every status except `available` as taken**, so Phase 6 can add one without breaking them.

## What was checked, and what was not

On throwaway databases with Postgres 18 and Prisma 7.10, the largest with about 1.1 million seats:

| Question                                                                          | Result                                                                                                                                                                                                                                                |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Does the migration apply after the three that are on `main`?                      | Yes, and Prisma sees no difference to the schema                                                                                                                                                                                                      |
| Does the database refuse bad rows?                                                | Yes: the same seat twice and the same section name twice. Not a price of 0 or an incomplete seat: TASK-029 refuses those                                                                                                                              |
| How much does "is anything free" read for two sections of 25,000 places (SC-001)? | 8 pages when both are sold out. Between the sell-out and the next `VACUUM`: 25,400 pages and 23 ms for the first answer, 179 pages and 0.3 ms for each one after it. The same with 24,000 of 25,000 places taken: 175 pages, and 9 after the `VACUUM` |
| And with `EXISTS`?                                                                | The same 8 pages after a `VACUUM`, but 1,846 pages and about 21 ms for every answer before it                                                                                                                                                         |
| How large is a map with 5,000 seats (SC-002)?                                     | 0.44 MB in one section, 0.48 MB in 200, read and written as JSON in about 50 ms                                                                                                                                                                       |
| Can standing places be sold twice with the lock of the design (§4)?               | 2,000 requests on 100 connections for 1,000 places: 1,000 orders, 1,000 different places. Each was one SQL statement; TASK-035 proves it through the API                                                                                              |

**Not measured before the approval**: the same answers through the API, and the contract check with the new operation. If one of them forces a change of the contract or the tables, that change needs a new approval.

The contract check runs against an empty database, so it reaches only the 400 and the 404 of this operation. TASK-034 gives it an event sold by seat, and TASK-035 one sold by section.

## Tests

| AC      | Test                              | What it does                                                                                                                                                                                                                                                                                                                                                          |
| ------- | --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-24.1 | `test/seats/seat-map.int-spec.ts` | Two sections with rows of different lengths, one of them with 27 rows and one with accents and HTML in its name, inserted in another order: exactly the listed fields, sections by name, rows `A` to `Z` and then `AA`, seat 10 after seat 9. An event without sections: an empty list. The database refuses a second seat A1 and a second section with the same name |
| AC-24.2 | `test/seats/seat-map.int-spec.ts` | One held seat in the first section and all held in the second. A section without any seat is not available                                                                                                                                                                                                                                                            |
| AC-24.3 | `test/seats/seat-map.int-spec.ts` | A seated and a standing section: exactly the listed fields, also after the event has started                                                                                                                                                                                                                                                                          |
| AC-24.4 | `test/seats/seat-map.int-spec.ts` | For a seated and a standing section: the last free place is set to held and back to available, with the seat map read each time                                                                                                                                                                                                                                       |
| AC-24.5 | `test/seats/seat-map.int-spec.ts` | A draft with sections and an unknown ID: the same 404 without the correlation ID. `abc` as an ID: 400                                                                                                                                                                                                                                                                 |
| AC-24.6 | `test/seats/seat-map.int-spec.ts` | `SeatsService.listSections` for a draft sold by seat and one sold by section                                                                                                                                                                                                                                                                                          |

- The last test of the file searches every answer for the names of drafts and for the ID of every seat of an event sold by section (SC-003), with a control that seats of an event sold by seat are found.
- The rows are put into the database by one helper, `test/support/seats.ts`, which TASK-026 uses too. Events come from the helper of TASK-023.
- `test/auth/public-operations.int-spec.ts` lists the operations that need no token. The new one is added there.
- **SC-001 and SC-002 are measured once more, by hand, on the finished code**, SC-001 also right after a sell-out, and the result goes into the pull request. A test for them would be slow and depend on the machine.

## Project Structure

```text
packages/contracts/openapi.yaml                # + GET /events/{eventId}/seats
apps/api/prisma/
├── schema.prisma                              # + Section, Seat, SeatingType, SeatStatus
└── migrations/<timestamp>_seats/
apps/api/src/
├── app.module.ts                              # + SeatsModule
├── events/events.module.ts                    # exports EventsService
└── seats/
    ├── seats.module.ts
    ├── seats.controller.ts
    ├── seats.schemas.ts                       # the ID in the path
    ├── seats.service.ts                       # getSeatMap and listSections
    ├── seats.repository.ts                    # the two questions to the database
    └── seat-map.ts                            # from rows to the answer
apps/api/test/
├── support/seats.ts                           # puts sections and seats into the database
├── seats/seat-map.int-spec.ts
└── auth/public-operations.int-spec.ts         # + the new public operation
README.md                                      # the status line
```

With the spec: ADR 0010, the design of Phase 1, and the sentences of the constitution, the mission, the roadmap, ADR 0008 and the README that said every seat has a number.

## Risks

- **Other open tasks**: "Create the first admin from configuration" (TASK-011) changes no table. If another migration reaches `main` first, this one gets a newer timestamp. If another task amends the constitution or adds an ADR first, this one takes the next number.
- **The lock and this read meet in TASK-026.** Reading takes no lock on a seat and never waits for one, so a visitor who loads the map cannot slow down a hold.
- **0.5 MB for each reader of a full map** is a lot during a sale. It was accepted with the design (§2) and is the first candidate for the cache of Phase 2.
