# Implementation Plan: US-28 Hold several seats at once, or none

**Branch**: `feature/028` | **Date**: 2026-12-30 | **Spec**: [spec.md](spec.md)

## Summary

`POST /orders` accepts up to as many seats as the event allows. The query that locks the seats, the write of the order and the transaction around both take a list already (TASK-026), so all or none holds without a change. New are the limit of the event, the check of the start time on the clock of the database, before the transaction and as its last step, a fixed order of the seats in the answer, and one log line after the commit.

## Technical Context

**Language/Version**: TypeScript 6.0 on Node.js 26

**Primary Dependencies**: NestJS 12.6, Prisma 7.10, Zod 4, `nestjs-pino`. Nothing new.

**Storage**: PostgreSQL 18. No migration.

**Testing**: Jest 30, Supertest 7, Testcontainers 12

**Performance Goals**: 100 overlapping requests are all answered in less than 1 second on a developer's machine (SC-002).

**Constraints**: 10 database connections, 2 seconds of waiting for one, 4 seconds for a transaction (TASK-021).

**Scale/Scope**: about 14 files and 420 added lines, about 30 of them for the contract, 80 for code and 310 for tests. That is inside the size guide.

## Constitution Check

| Principle                           | Result | Why                                                                                                                                           |
| ----------------------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| I. Spec first                       | ✅     | No code before gate 1. "What was checked" used a throwaway database and no project code. What this replaces in feature 026 is marked there.   |
| II. Contract-first                  | ✅     | The changed operation goes into the shared contract first.                                                                                    |
| III. Every AC is tested             | ✅     | See "Tests". The overlapping requests run against a real Postgres.                                                                            |
| IV. Correctness before performance  | ✅     | One lock order for everyone. The unique index of TASK-026 stays as the second guard.                                                          |
| V. Evolve in stages                 | ✅     | Postgres only, nothing new.                                                                                                                   |
| VI. Explicit state machines         | ✅     | A seat changes only through the function of TASK-026. An order is still only created, always as `held`; its first change comes with TASK-032. |
| VII. Reliable messaging             | –      | None before Phase 4.                                                                                                                          |
| VIII. Observability is part of done | ⚠️     | The log line per change of an order arrives, which feature 026 had left out. No traces and no metrics yet: see Complexity Tracking.           |
| IX. Simplicity                      | ✅     | No new operation, table or module. No total and no hint which seat was taken.                                                                 |
| Security                            | ⚠️     | The limit is checked on the server and the error repeats no ID. No `Idempotency-Key` and no rate limit: Complexity Tracking.                  |

### Complexity Tracking

| Deviation                                                                     | Why                                                                                                                                               | Simpler alternative rejected because                                                                  |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| "Security and Configuration": a booking endpoint without an `Idempotency-Key` | As in feature 026: it arrives with Redis in Phase 2 (design, §5). A repeated hold gets a 409 for the customer's own seats and holds nothing twice | Keys in a table of Postgres would be replaced in Phase 2                                              |
| SEC-API-001: no rate limit                                                    | As in feature 026: limits arrive with Redis in Phase 2. One request can now take 10 seats instead of 1, but nothing is deployed before Phase 8    | A limit in memory would need a technology that is not in the tech stack, and Phase 2 would replace it |
| Principle VIII: no traces and no metrics                                      | The roadmap brings OpenTelemetry, Prometheus and Grafana in Phase 7                                                                               | They would come ahead of their phase (Principle V)                                                    |

## Design

### From a request to held seats

What changes in the steps of [feature 026](../026-hold-seat/plan.md#from-a-request-to-a-held-seat) is in bold:

1. The guards check the token and the role.
2. The body is checked: **1 to 10 seat IDs, none of them twice**.
3. `OrdersService.hold` asks `events` for the published event and refuses one sold by section. **Then it refuses more seats than `maxSeatsPerOrder`, and an event that has started.**
4. The transaction locks the seats, checks them and sets them to held. **They come back in the order of the seat map.**
5. The order and its seats are inserted.
6. **The start time is checked again, as the last query of the transaction.**
7. **After the commit, the log line is written**, and the controller answers 201.

An exception in steps 4 to 6 rolls everything back.

- **The limit of the event is safe outside the transaction**, because nothing changes a published event (design, §3).
- **The IDs are set to lower case before they are compared**, so one seat in two spellings counts as twice. Without this check, the lock would return fewer rows than IDs, and the customer would get a misleading 404.
- **The limit of 10 in the schema** is the most an organizer can set. It is checked before the event is read, so the error for 11 seats says 10, also if the event allows 4. It keeps a list of thousands of IDs away from the database. Both checks use the same text, with their own number.

### The lock

The locking query stays as it is, inside a `WITH`. Around it comes the order for the answer:

```sql
WITH locked AS (
  SELECT seats.id, seats.row, seats.number, seats.row_position, seats.status, sections.name, sections.price
  FROM seats JOIN sections ON sections.id = seats.section_id
  WHERE seats.id = ANY(…) AND sections.event_id = …
  ORDER BY seats.id
  FOR UPDATE OF seats
)
SELECT … FROM locked ORDER BY name, row_position, number
```

- **`ORDER BY seats.id` is what prevents a deadlock**, and it looks as if the outer `ORDER BY` made it unnecessary. It gets a comment. Postgres sorts first and locks then, one row after the other, whatever order the customer sent.
- **Postgres runs a `WITH` that locks rows as a step of its own**, before the outer query, and never merges the two.
- **Sorting in the database** gives the section names the same order as in the seat map. JavaScript would compare them by other rules.

### The start of the event

`OrdersRepository.hasPassed(client, moment)` asks the database whether `clock_timestamp()` has reached a moment. The service calls it with the start time of the event: with the normal client before the transaction, and with `tx` at its end.

- **`clock_timestamp()`, not `now()`**, which returns the time at which the transaction began. A request that waited beyond the start would still get its seats.
- **It is also asked when a seat turns out to be taken.** Someone who waited beyond the start would otherwise read that the seat is gone, and look for another one that nobody can hold any more (AC-28.5).
- **The same clock every time.** If the first check used the clock of the API, a clock that is ahead would refuse customers too early.
- **The first check** spares a started event the lock, and gives every hold the same answer, also one for a seat that is taken (AC-28.5).
- **The check is in `booking`, not in `events`**, because it has to run on the connection of the transaction, and Phase 5 moves `events` into another service.

### The log line

`OrdersService` writes `{ orderId, oldStatus: 'pending', newStatus: 'held' }` with the text `Order changed`, at the level `info`, once the transaction is committed. Pino adds the correlation ID.

- **After the commit**, because a line inside the transaction would also be written for a hold that is rolled back at the last check.
- **`pending` is only a word in this line.** The database and the contract do not know it (design, §3).
- **No customer ID**: the design names the fields, and the stored order has it.

### Rejected

- **Locking one seat after the other, in the order they were sent**: two customers with opposite orders end in a deadlock every time (see below).
- **Repeating a transaction that ended in a deadlock**: with one lock order there is none.
- **Holding the seats that are free and naming the others**: the opposite of what the customer wants (spec, "Context").
- **A lock on the event** until the hold is stored: every hold of an event would wait for every other.

## Contract

[contracts/openapi.yaml](contracts/openapi.yaml) is the shared file with these changes to `POST /orders`. No schema or field is new:

- `seatIds` takes up to 10 IDs instead of 1, and no ID twice.
- The 409 also has the code `EVENT_ALREADY_STARTED`.
- `CustomerOrder.seats` says in which order the seats come.
- The descriptions and the example speak of several seats.

**No client breaks**: every request that was valid still is, and an order could have 10 seats from the start. A client that knows only `SEAT_UNAVAILABLE` for a 409 now also gets another code.

The contract check has no login yet, so it reaches the 401 and the errors of a broken body, as before. TASK-034 adds a customer.

## What was checked

With SQL in a throwaway Postgres 18 with the migrations of `main`, no project code. The database had 4,000 seats and 10 connections for the requests, and its default was `REPEATABLE READ`.

| Question                                                                                  | Result                                                                                                                          |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Does the `WITH` still lock in the order of the IDs?                                       | Yes: the plan sorts by ID, then locks, then sorts for the answer                                                                |
| Two customers want two seats in opposite orders                                           | 5 of 5 rounds: one gets both, the other a 409                                                                                   |
| The same, locking one seat after the other as sent                                        | **5 of 5 rounds: a deadlock**, which would be a 500                                                                             |
| Another request has the lowest of 4 seats: are the other 3 still free while a hold waits? | Yes, 40 of 40. **Without `ORDER BY seats.id`: in 26 of 40 rounds it has locked another seat first**                             |
| 100 customers with 1 to 4 of the same 10 seats, 5 rounds                                  | Each time 5 to 7 orders and otherwise only 409. No seat in two orders, no held seat without one. Last answer after 68 to 102 ms |
| The event starts while a hold waits                                                       | Refused, no seat held. **With `now()` instead: both seats held after the start**                                                |

**Not checked before the approval**: the same through HTTP and Prisma. The tests of AC-28.3 and AC-28.5 show it.

## Tests

All in the new file `test/booking/hold-several-seats.int-spec.ts`, on a database that defaults to `REPEATABLE READ`, unless another file is named.

| AC      | What the test does                                                                                                                                                                                                                                                                                                                                                                                           |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| AC-28.1 | 4 seats of two sections with different prices, sent out of order and among them the rows Z and AA: 201, in the order of the seat map, each with its price. One stored order with 4 seats, and the seat map shows them as held. The customer is named in every row                                                                                                                                            |
| AC-28.2 | One of three seats is held: 409, and the other two stay available. One is unknown, or belongs to another event: 404. One unknown and one held: 404. No order each time                                                                                                                                                                                                                                       |
| AC-28.3 | **The lock order**: the test holds the lock on the seat with the lower ID, and a hold for it and a seat with a higher ID, stored before it, waits. The other seat can still be locked by someone else. **The race**: 100 customers, each with 2 to 4 of 10 seats, shuffled: only 201 and 409, at least one 201, every seat in at most one order, and the held seats are exactly those of the orders (SC-001) |
| AC-28.4 | No seat, 5 seats where 4 are allowed, 2 where 1 is allowed, 11 seats, one seat twice, and once more in upper case: 400 for `seatIds` with the exact text, and no ID in the answer. No order, and the seats stay available                                                                                                                                                                                    |
| AC-28.5 | An event that has started, with a free and with a held seat: 409 `EVENT_ALREADY_STARTED`. An event that starts in 2 seconds: the test holds the lock on a seat until after the start, and the waiting request gets the same 409. No order, and no seat has changed                                                                                                                                           |
| AC-28.6 | A hold writes one line with exactly the listed fields, and the correlation ID of its answer. A 409 of each kind, a 404 and a 400 write none                                                                                                                                                                                                                                                                  |

- **The lock order is tested on its own**, because the race alone would not notice that `ORDER BY seats.id` is missing: Postgres then picks the same wrong order for everyone most of the time. The test picks two seats of which the one that is stored later has the lower ID. It is written first and must fail without that line.
- **The race holds one of the 10 seats until Postgres shows waiting requests**, as in feature 026, so they really meet. At least 10 choices contain it, so in the end all 10 connections of the API wait.
- **The start time of the waiting event comes from the clock of the database**, because the clock of its container can differ from that of the test. The whole wait stays below the 4 seconds that a transaction may take.
- **The last test counts** that refused requests left no order and no held seat (SC-003), as in feature 026.
- **`test/booking/hold-seat.int-spec.ts` loses one row**: two seats are no longer refused. The row for an empty list gets the new text.
- **The helpers of that file which both need** (`send`, the stored orders, the seat map) move to `test/support/booking.ts`.

## Project Structure

```text
packages/contracts/openapi.yaml                # POST /orders
apps/api/src/
├── common/errors/error-messages.ts            # + eventAlreadyStarted; seatUnavailable for several seats
├── common/validation/validation-messages.ts   # no seat, too many, twice; without oneSeat
├── seats/seats.repository.ts                  # the order of the answer
└── booking/
    ├── orders.schemas.ts                      # 1 to 10 seats, none twice
    ├── orders.repository.ts                   # + hasPassed
    └── orders.service.ts                      # the limit, the start, the log line
apps/api/test/
├── support/booking.ts                         # + what both files need
├── booking/hold-seat.int-spec.ts              # without the replaced row
└── booking/hold-several-seats.int-spec.ts
README.md                                      # the status line
```

## Open at the same time

- **TASK-041** (log out) changes `auth`. Both add to `openapi.yaml`, `docs/tasks.md` and the status line of the README, which a rebase solves.
- **TASK-029** (add a section) changes `seats`, so it waits until this story is merged (design, §7: one open story per module).

## Risks

- **A later change removes `ORDER BY seats.id`** because the outer sort seems to be enough. The comment and the test of the lock order guard it.
- **A hold now has two more queries**, one before the transaction and one in it, each less than a millisecond. SC-002 is measured on the finished code, for 100 overlapping requests and again for 100 requests for one seat.
- **One request can take 10 seats, so one person blocks an event faster than before.** Holds that end and rate limits arrive in Phase 2, and nothing is deployed before Phase 8.
