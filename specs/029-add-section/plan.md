# Implementation Plan: US-29 Add a section of seats with a price

**Branch**: `feature/029` | **Date**: 2026-12-30 | **Spec**: [spec.md](spec.md)

**Waits for TASK-028**: the code starts only when "Hold several seats at once, or none" (TASK-028, `feature/028`) is on `main` and this branch is rebased onto it. The owner allowed on 2026-12-30 that this spec is written before that. See [Open at the same time](#open-at-the-same-time).

## Summary

`POST /events/{eventId}/sections` creates a section and all its seats in one transaction. The seats are not sent to the database one by one: the API sends the labels and lengths of the rows, and one SQL statement makes the seats from them. That is what makes 10,000 places in one standing section possible. A lock for each event lets its sections be added one after the other, so that the limits and the unique name also hold for requests at the same moment.

## Technical Context

**Language/Version**: TypeScript 6.0 on Node.js 26

**Primary Dependencies**: NestJS 12.6, Prisma 7.10, Zod 4. Nothing new.

**Storage**: PostgreSQL 18, the tables `sections` and `seats` of TASK-024, with the audit columns of TASK-042. No migration.

**Testing**: Jest 30, Supertest 7, Testcontainers 12

**Performance Goals**: the largest section, 2,000 seats or 10,000 standing places, in less than 1 second, and the API never stops answering others for more than 0.5 seconds (SC-002).

**Constraints**: 10 database connections, 4 seconds for a transaction, waiting for a lock included (TASK-021).

**Scale/Scope**: about 19 files and 780 added lines, about 170 of them for the contract, 260 for code, 330 for tests and 20 for the README. That is just inside the size guide of 800. If the code turns out larger, work stops and the owner decides about a split, as CLAUDE.md asks.

## Constitution Check

| Principle                           | Result | Why                                                                                                                                                                   |
| ----------------------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I. Spec first                       | ✅     | No code before gate 1, and none before TASK-028 is on `main`. "What was checked" ran in a scratch folder and a throwaway database.                                    |
| II. Contract-first                  | ✅     | The operation goes into the shared contract first. Request and answer are tied to the generated types.                                                                |
| III. Every AC is tested             | ✅     | See "Tests". Requests at the same moment run against a real Postgres.                                                                                                 |
| IV. Correctness before performance  | ✅     | The rows are the only record of how many places a standing section has (ADR 0010), so section and seats are one transaction, and the tests count them.                |
| V. Evolve in stages                 | ✅     | Inside the module `seats`, on Postgres only.                                                                                                                          |
| VI. Explicit state machines         | ✅     | A seat starts as `available`, as the design says (§3). No state changes here.                                                                                         |
| VII. Reliable messaging             | –      | None before Phase 4.                                                                                                                                                  |
| VIII. Observability is part of done | ⚠️     | Every request has its line with the correlation ID. No traces or metrics yet: see Complexity Tracking.                                                                |
| IX. Simplicity                      | ✅     | One operation, no migration, no new dependency. Two error codes, because an organizer reacts differently to each.                                                     |
| Security                            | ⚠️     | Role and owner are checked on the server. SQL has only bound values. No rate limit: below. No `Idempotency-Key`: no booking, and the unique name stops a second copy. |

### Complexity Tracking

| Deviation                                                                          | Why                                                                                                                                                                           | Simpler alternative rejected because                                                                  |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| SEC-API-001: no rate limit on adding sections                                      | Limits arrive with Redis in Phase 2. One request can create 10,000 rows, but only for an organizer, and an event has at most 50,000 seats. Nothing is deployed before Phase 8 | A limit in memory would need a technology that is not in the tech stack, and Phase 2 would replace it |
| Principle VIII: no traces or metrics, only structured logs with the correlation ID | The roadmap brings OpenTelemetry, Prometheus and Grafana in Phase 7, as in the stories before it                                                                              | Adding them now would bring in technology ahead of its phase (Principle V)                            |

## Design

### From a request to a section

1. `AccessTokenGuard`, then `RolesGuard` with `@Roles('organizer')`.
2. `ZodValidationPipe` checks the ID and the body.
3. `SectionsService.add` asks `EventsService.getOwn` for the event, which answers 404 if it is not there for this caller. A standing section in an event sold by seat gets a 400 for `seatingType`.
4. The service opens a transaction:
   1. it takes the lock of this event;
   2. it reads the names of the sections of this event and counts its seats, and refuses a name that is taken, then a limit that would be passed;
   3. it inserts the section, then its seats.
5. The controller answers 201 with an `OrganizerSection`. `seatCount` is the number of rows that the database says it has inserted, not the sum of the request.

Step 3 is outside the transaction and needs no lock: neither the organizer of an event nor the way it is sold ever changes. The organizer's ID comes from `@CurrentUser()`, without a cast, as [the plan of feature 027](../027-publish-event/plan.md#risks) asks.

This gets its own `sections.controller.ts`, `sections.service.ts` and `sections.repository.ts` in the module `seats`. The files `seats.*` stay about reading and holding seats.

### The seats

One statement creates the seats of a seated section:

```sql
INSERT INTO seats (section_id, row, row_position, number, created_by, updated_by)
SELECT …, rows.label, rows.position, number, …, …
FROM unnest(<labels>, <seats in each row>) WITH ORDINALITY AS rows (label, seats, position),
  generate_series(1, rows.seats) AS number
```

A standing section takes `generate_series(1, <places>)` and no row, position or number.

- **Why SQL, when every other insert uses Prisma**: `createMany` first builds each seat as an object and then sends every value. For 10,000 seats that passes the 4 seconds, and for 5,000 it blocks the whole API for about a second, also for customers who hold seats at that moment ("What was checked"). A seated section has at most 2,000 seats and might do without SQL, but a standing one needs it, and one way for both is simpler than two.
- **The statement names the user** ([DB-WRITE-001](../../docs/coding-standards.md#db-write-001-every-write-names-its-user)). The database fills the ID, the state and the two times from the defaults of the columns. It is the first raw SQL in the API that writes rows, which [ADR 0011](../../docs/adr/0011-id-and-audit-columns-in-every-table.md) allows and the lint rule cannot check, so a test reads the columns.
- **`rowLabel(position)`** gives A to Z, AA, AB and so on. The test helper has this function already; it moves into `src/seats/` and the helper imports it, so there is one copy. Its unit test compares it with written-out labels. A section of this story ends at row T. The labels after Z stay, because the seat map promises their order (AC-24.1) and its tests create such rows with the helper.
- **That a seat has all of row, position and number or none of them** (design, §2) follows from the two statements: no request can choose them one by one.

### One section at a time for each event

`SELECT pg_advisory_xact_lock(<constant>, hashtext(<event ID>))` is the first statement of the transaction. Postgres releases it with the transaction.

- **Without it, the limits do not hold**: requests at the same moment all count the same seats and all fit. Tried: an event with 49,000 of 50,000 seats ended with 59,000.
- **It locks no row.** Customers who hold seats in another section of the event do not wait for it.
- **The ID is that of the stored event**, not the text of the request: the same ID in upper case would give another lock.
- **Two events can share a hash.** Then they wait for each other for a moment, and nothing else happens.
- **The lock of TASK-010 has one number, this one has two.** Postgres keeps the two kinds apart, so they never meet.
- **The transaction names its isolation, `ReadCommitted`**, as in TASK-010 and TASK-026. With `REPEATABLE READ` as the default of a database, the count after the wait would still see the state before it.
- **The unique index on event and name stays as a second guard.** Behind the lock it is never reached. If it ever were, the answer would be a 500, and nothing would be stored.
- **Waiting counts towards the 4 seconds.** At most 10 requests can wait, one for each connection, and together they can add at most the 50,000 seats of the event. See "Risks".

### Checking the request

`seatingType` decides between two strict forms (`z.discriminatedUnion`), so `places` in a seated section is an unknown field, and `rows` is a missing one.

- The rule for one line of plain text moves from `events.schemas.ts` to `common/validation/`, with the length as a parameter. Events keep their 200 characters.
- Three rules have no text yet: a kind that does not exist or is missing, a list that is too short or too long, and a standing section in an event sold by seat. They join the others in `validation-messages.ts`.

### Rejected

- **`createMany` with a limit of 5,000 seats**: needs no SQL, but blocks the API for about a second for each such section.
- **A limit of 20,000 or 50,000 places in a standing section**: 20,000 took up to 1.4 seconds, and 50,000 did not fit into the 4 seconds.
- **Taking the lock last, after the seats are inserted**: the last of 10 requests was done a little earlier in 5 of 6 rounds. But in the sixth, all 10 ran out of time, and a request that is refused has first written everything.
- **Locking the row of the event**: it belongs to `events`, which is another service from Phase 5 on.
- **No highest price**: the column is a 32-bit whole number, so a price above 2,147,483,647 would end with a 500, and a price with too many zeros could never be corrected.
- **A counter of seats on the event or the section**: a second truth next to the rows (ADR 0010).
- **Finding a taken name through the error of the unique index**: needs no reading first, but the names are read anyway to count the sections.
- **Answering with all seats**: up to 0.5 MB that the organizer has just described.

## Contract

[contracts/openapi.yaml](contracts/openapi.yaml) is the shared file of `main` on 2026-12-30 with these changes:

- `POST /events/{eventId}/sections`, with an example for each kind of section
- `CreateSectionRequest`, which is either a `CreateSeatedSectionRequest` or a `CreateStandingSectionRequest`, and the two schemas `NewSectionName` and `NewSectionPrice` that both use
- `OrganizerSection`, the answer
- the text of the tag `seats`

Nothing that exists changes, so no client breaks. TASK-028 changes other parts of the same file. After the rebase, only the changes above go into the shared file, not the copy.

Two rules are only in the descriptions, because a schema cannot express them: no standing section in an event sold by seat, and the limits of the event.

The contract check has no organizer yet, so it reaches the errors that come before the role. TASK-034 adds one, and with it the other answers.

## What was checked

On 2026-12-30, on a throwaway Postgres 18 in Docker on a laptop, with the migrations of `main`, so with the audit columns and all indexes, and with the Prisma client of the API and its settings. Each number is a whole transaction: lock, check, section and seats. Other work ran on the laptop at the same time, so the numbers vary. The sizes come from before the limit of 20 rows with 100 seats each; the largest seated section is now smaller than all of them.

| Seats in one section | `createMany`: median, longest       | One SQL statement: median, longest |
| -------------------- | ----------------------------------- | ---------------------------------- |
| 5,000                | 0.7 to 1.0 s, 1.4 s                 | 0.14 to 0.29 s, 1.2 s              |
| **10,000**           | 2.8 s or more, **ended at the 4 s** | **0.17 to 0.32 s, 0.44 s**         |
| 20,000               | 2.7 s or more, ended at the 4 s     | 0.8 to 1.2 s, 1.4 s                |
| 50,000               | not tried                           | **ended at the 4 s**               |

| Question                                                                        | Result                                                                                                                                                          |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| How long can the API answer nobody else while it adds 5,000 seats?              | `createMany`: up to 1.1 s. One statement: about 0.02 s, and at most 0.2 s for 10,000                                                                            |
| 10 requests at once, 5,000 seats each, for one event, which fills it            | In a run of its own, 3 of 3 rounds: all created, the last after 1.3 to 3.3 s. **Right after the `createMany` runs, 2 of 2 rounds had a request end at the 4 s** |
| 10 requests at once, 10,000 seats each, for one event                           | 3 of 3 rounds: 5 created, 5 refused, exactly 50,000 seats, the last after 1.8 to 3.2 s                                                                          |
| The same two with the lock taken last                                           | In 5 of 6 rounds the last one after 1.0 to 2.5 s. **In the sixth, none was created**                                                                            |
| 49,000 seats, then 10 requests at once with 1,000 each                          | With the lock 50,000. **Without it 59,000**                                                                                                                     |
| 10 requests at once with the same name                                          | One section, with exactly its 100 seats                                                                                                                         |
| Rows of different lengths, 27 of them                                           | Row 26 is Z, row 27 is AA, each counts from 1, all available, and the user is in every row                                                                      |
| Does the proposed contract give valid types, and do the two forms refuse a mix? | Yes. `rows` in a standing section: "is not allowed", and `places`: "is required"                                                                                |

**Not checked before the approval**: the operation itself, because it does not exist yet. SC-002 is measured again on the finished code.

## Tests

In the new file `test/seats/add-section.int-spec.ts`, on a database that defaults to `REPEATABLE READ`, unless another file is named.

| AC      | What the test does                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-29.1 | A draft sold by seat gets a section with 20 rows of different lengths, one of them with 100 seats, and a name with accents and white space around it: 201 with exactly the five fields. After publishing, the public seat map has exactly the expected rows and numbers, all available. A second section, added to the published event, is in the map at once. Unit, `src/seats/row-label.spec.ts`: A, T, Z, AA, AZ and BA                                      |
| AC-29.2 | An event sold by section gets a standing section with 10,000 places, the most, and a seated one: 201, and the database has exactly 10,000 rows without row, position and number. The seat map shows both as available and no number                                                                                                                                                                                                                             |
| AC-29.3 | A draft and a published event of another organizer, and an unknown ID: the same 404 without the correlation ID. A customer and an admin, for an event that names their own account as its organizer: 403, also with an invalid body. No token and a broken token: 401. Nothing is created. Then the other organizer adds the same section, so the 404 was not about the section                                                                                 |
| AC-29.4 | Each field missing; an unknown field; an empty name, one with 101 characters, one with a line break; a price of 0, 1.5, 100,000,001 and as a text; no rows, 21 rows, a row of 0, of 1.5 and of 101 seats; 0 and 10,001 places; the other kind's field; a kind that does not exist; a standing section in an event sold by seat; `abc` as an ID: 400 with the field and its text, and no value repeated. Several mistakes at once: all named. Nothing is created |
| AC-29.5 | The same name again, and with white space around it: 409, and the first section keeps its seats. In another event, and in lower case: 201. 10 requests with one name at the same moment: one 201 and nine 409, one section with exactly its seats                                                                                                                                                                                                               |
| AC-29.6 | By seat: 4,999 seats in three sections, then 2 are refused and 1 is created, then 1 more is refused. By section: the same around 50,000, with standing sections. 199 sections, then one is created and the next refused. Each 409 names its limit. A taken name in a full event: `SECTION_NAME_TAKEN`. 10 requests with 1 seat each at the same moment, with room for 5: five 201 and five 409, and exactly the limit is stored                                 |

- **The requests at the same moment really meet.** The test locks the table `sections` against writing but not against reading, waits with `test/support/locks.ts` until all 10 requests wait, and then lets go. Without the lock of this story, all of them have counted by then, and the tests fail. They are written first and tried without it.
- **All or nothing (FR-008)** has a test of its own under AC-29.1: `whileCommitsAreRefused` of TASK-012, with `INSERT ON seats` added to its list, makes the commit fail. The answer is a 500, and neither the section nor a seat exists. It would find a section that is stored before its seats.
- **AC-42.2 has a test here too**, for FR-011: the section and all its seats name the organizer in both columns.
- **Nothing is created** is checked by counting both tables (SC-003).
- The sections close to a limit are made through the API where they have many seats, because the test helper would need seconds for them. The 199 sections without seats are put into the database directly.
- Every error goes through `expectProblem` of feature 006. The check of the public operations (AC-09.6) covers the new operation without a change.
- The new texts for lists and kinds get rows in `src/common/validation/validation-messages.spec.ts`. The tests of TASK-025 show that events still check their names as before.

## Project Structure

```text
packages/contracts/openapi.yaml                # + POST /events/{eventId}/sections
apps/api/src/
├── common/errors/error-messages.ts            # + the two new codes
├── common/validation/text-line.ts             # the rule for one line of text, from events.schemas.ts
├── common/validation/validation-messages.ts   # + four texts, + .spec.ts
├── events/events.schemas.ts                   # uses text-line.ts
└── seats/
    ├── sections.controller.ts                 # POST
    ├── sections.service.ts                    # the event, the transaction, the limits
    ├── sections.repository.ts                 # the lock, the names, the count, the inserts
    ├── sections.schemas.ts                    # the two forms
    ├── organizer-section.ts                   # the answer
    ├── row-label.ts                           # A to Z, AA, …, + .spec.ts
    └── seats.module.ts                        # + the three classes
apps/api/test/
├── support/refused-commits.ts                 # + INSERT ON seats
├── support/seats.ts                           # imports rowLabel
└── seats/add-section.int-spec.ts
README.md                                      # how to add a section
docs/tasks.md                                  # done
```

## Open at the same time

- **"Hold several seats at once, or none" (TASK-028)** changes `seats.repository.ts` and is not merged. The rule is one open story per module (design, §7), and the owner made an exception for this spec only. So no code is written here before TASK-028 is on `main`, also if this spec is approved earlier. This story does not touch `seats.repository.ts`. Both add texts to `error-messages.ts` and `validation-messages.ts`, and both change `openapi.yaml`, the README and `docs/tasks.md`. If the rebase changes this spec, the contract or the design above, the owner approves it again.
- **"See my orders" (TASK-030)** is specified at the same time and changes only `booking`. Its operations go into `openapi.yaml` too.
- **"Log out" (TASK-041)** changes `auth`.

## Risks

- **Filling a whole event with many requests at once comes close to the 4 seconds** on a busy machine, and a request that runs out of time gets a 500. Nothing of it is stored, and it can be sent again (spec, "Edge Cases"). Sections of a usual size take milliseconds. Phase 3, whose editor sends them, should send them one after the other.
- **Such requests also keep database connections busy** that customers need. Rate limits arrive in Phase 2.
- **A later story that writes sections or seats without the lock** could break the limits. The lock and the insert are next to each other in `sections.repository.ts`, and no other module may write these tables ([ADR 0009](../../docs/adr/0009-module-boundaries.md)).
- **A wrong price or row cannot be corrected.** The README says so before the command.
