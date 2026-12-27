# Implementation Plan: US-26 Hold a seat

**Branch**: `feature/026` | **Date**: 2026-12-27, changed on 2026-12-30 for TASK-042 | **Spec**: [spec.md](spec.md)

## Summary

A new module `booking` with the tables `orders` and `order_seats` and one operation, `POST /orders`. It asks `events` for the published event, opens a transaction, lets `seats` lock the seat and set it to held, and stores the order in the same transaction. The lock lets one request through at a time, so the second one sees that the seat is taken. A unique index refuses a second order for the seat, in case the lock is ever wrong.

## Technical Context

**Language/Version**: TypeScript 6.0 on Node.js 26

**Primary Dependencies**: NestJS 12.6, Prisma 7.10, Zod 4. Nothing new, but Prisma's preview feature `partialIndexes` is turned on, as the design decided (§2).

**Storage**: PostgreSQL 18. New tables `orders` and `order_seats`, one enum type, two foreign keys, two unique indexes, one of them with a condition, and one normal index.

**Testing**: Jest 30, Supertest 7, Testcontainers 12

**Performance Goals**: 100 requests for one seat are all answered in less than 1 second on a developer's machine (SC-002).

**Constraints**: 10 database connections, 2 seconds of waiting for one, 4 seconds for a transaction (TASK-021). No Redis before Phase 2.

**Scale/Scope**: about 25 files and 890 added lines, about 130 of them for the contract, 320 for code and the migration, and 440 for tests. That is above the size guide of 800 lines and below the 1,000 that the design allows for this story (§8).

## Constitution Check

| Principle                           | Result | Why                                                                                                                                                                              |
| ----------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I. Spec first                       | ✅     | No code before gate 1. "What was checked" ran in a scratch folder and a throwaway database.                                                                                      |
| II. Contract-first                  | ✅     | The operation goes into the shared contract first. The request schema and the answer are tied to the generated types.                                                            |
| III. Every AC is tested             | ✅     | See "Tests". The 100 requests run against a real Postgres.                                                                                                                       |
| IV. Correctness before performance  | ✅     | The lock decides, and the unique index refuses what the lock would miss. The test fails without the lock.                                                                        |
| V. Evolve in stages                 | ✅     | A module of the monolith, on Postgres only. No foreign key to `events` or `users` (ADR 0009).                                                                                    |
| VI. Explicit state machines         | ✅     | One function decides whether a seat may change its state. An order is only created, always as `held`. TASK-032 brings the first change of an order, and the function for it.     |
| VII. Reliable messaging             | –      | None before Phase 4.                                                                                                                                                             |
| VIII. Observability is part of done | ⚠️     | Every request has its line with the correlation ID. No line per change of an order, no traces and no metrics yet: see Complexity Tracking.                                       |
| IX. Simplicity                      | ✅     | One operation and one transaction. No retry, no total, no name of the event.                                                                                                     |
| Security                            | ⚠️     | Role checked on the server, customer taken from the token, unknown fields refused, no answer says who holds a seat. No `Idempotency-Key` and no rate limit: Complexity Tracking. |

### Complexity Tracking

| Deviation                                                                       | Why                                                                                                                                                                                                              | Simpler alternative rejected because                                                                                                 |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| "Security and Configuration": a booking endpoint without an `Idempotency-Key`   | It arrives with Redis in Phase 2 (design, §5). Until then a repeated hold is safe but unfriendly: the customer gets a 409 for their own seat                                                                     | Keys in a table of Postgres would be replaced in Phase 2                                                                             |
| SEC-API-001: no rate limit, so one customer can hold every seat, order by order | The rule asks for limits through Redis, which arrives in Phase 2, together with the end of a hold. Nothing is deployed publicly before Phase 8                                                                   | A limit in memory would need a technology that is not in the tech stack, and Phase 2 would replace it                                |
| Principle VIII: no log line per change of an order, no traces and no metrics    | The design gives the log line to TASK-028, the next story of this module. The roadmap brings OpenTelemetry, Prometheus and Grafana in Phase 7. The stored order has its customer, its time and its state already | The log line here would make the largest story of the phase larger; traces and metrics would come ahead of their phase (Principle V) |

## Design

### Tables `orders` and `order_seats`

```prisma
enum OrderStatus {
  held
  cancelled

  @@map("order_status")
}

model Order {
  id         String      @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  customerId String      @map("customer_id") @db.Uuid
  eventId    String      @map("event_id") @db.Uuid
  status     OrderStatus
  seats      OrderSeat[]
  createdAt  DateTime    @default(now()) @map("created_at") @db.Timestamptz
  createdBy  String      @map("created_by") @db.Uuid
  updatedAt  DateTime    @default(now()) @updatedAt @map("updated_at") @db.Timestamptz
  updatedBy  String      @map("updated_by") @db.Uuid

  @@index([customerId, createdAt, id])
  @@map("orders")
}

model OrderSeat {
  id         String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  orderId    String    @map("order_id") @db.Uuid
  seatId     String    @map("seat_id") @db.Uuid
  price      Int
  releasedAt DateTime? @map("released_at") @db.Timestamptz
  order      Order     @relation(fields: [orderId], references: [id], onDelete: Restrict)
  seat       Seat      @relation(fields: [seatId], references: [id], onDelete: Restrict)
  createdAt  DateTime  @default(now()) @map("created_at") @db.Timestamptz
  createdBy  String    @map("created_by") @db.Uuid
  updatedAt  DateTime  @default(now()) @updatedAt @map("updated_at") @db.Timestamptz
  updatedBy  String    @map("updated_by") @db.Uuid

  @@unique([orderId, seatId])
  @@unique([seatId], where: { releasedAt: null })
  @@map("order_seats")
}
```

- **Both tables have an ID and the four audit columns** ([DB-TABLE-001](../../docs/coding-standards.md#db-table-001-every-table-has-an-id-and-four-audit-columns)), and each model has a file of its own, `order.prisma` and `order-seat.prisma`. A seat appears at most once in an order, which the unique index on both IDs keeps. The existing test of AC-42.1 checks the new tables without a change.
- **The unique index on the seat alone covers only rows that are not released**, so a seat can be sold again after a cancellation. Prisma writes it as `CREATE UNIQUE INDEX … WHERE ("released_at" IS NULL)`, and the migration stays what Prisma generates ([DB-MIG-001](../../docs/coding-standards.md#db-mig-001-migrations-are-generated-by-prisma)).
- **`customer_id` and `event_id` have no foreign key** (ADR 0009). Between an order, its seats and `seats` there are normal ones, because Phase 5 keeps them in one service.
- **The status has no default.** Whoever creates an order has to say it.
- **`cancelled` exists from the start**, in the database and in the contract, as the design decided (§3). TASK-032 then breaks no client.
- **`created_at` has the type of every table, and its value has whole milliseconds**, as much as JavaScript keeps, so the cursor of TASK-030 can hold it without losing anything. Prisma sets the time itself and sends it with the row. The default of the database, which has microseconds, is only used by SQL written by hand. A test reads the stored value, so it fails if a new version of Prisma leaves the time to the database.
- **The index on customer, time and ID** is for the list of TASK-030. It comes with the table, because the design plans no migration for that story (§7).

### From a request to a held seat

1. `AccessTokenGuard`, then `RolesGuard` with `@Roles('customer')`. Both run before the body is checked, so an organizer or an admin gets 403 for any JSON body, and no query is made (AC-26.5).
2. `ZodValidationPipe` checks the body: a strict object with an event ID and a list of exactly one seat ID.
3. `OrdersService.hold` asks `EventsService.getPublished`, which throws the `NotFoundException` for a draft and for an unknown ID. If the event is sold by section, it throws a `BadRequestException` for the field `seatIds`. Both happen before the transaction, which is safe because neither can change once an event is published (design, §3).
4. It opens a transaction and passes it to `SeatsService.hold(tx, { eventId, seatIds, customerId })`:

   | Step | What happens                                                           | Otherwise                                            |
   | ---- | ---------------------------------------------------------------------- | ---------------------------------------------------- |
   | 1    | Lock the seat and read it, with the name and the price of its section  | Wait for the request that has the lock               |
   | 2    | Is there a row for every ID?                                           | `NotFoundException`                                  |
   | 3    | May this seat become `held`?                                           | `ConflictException` with the code `SEAT_UNAVAILABLE` |
   | 4    | Set it to `held` in the name of the customer, and return what was read | –                                                    |

5. `OrdersRepository.createHeld` inserts the order and its seat, with the price that step 1 read, in one nested write in the same transaction.
6. After the commit, the controller answers 201 with a `CustomerOrder`.

An exception inside the transaction rolls everything back, so a refused request leaves nothing behind.

**Every write names the customer** ([DB-WRITE-001](../../docs/coding-standards.md#db-write-001-every-write-names-its-user)), with the ID from the access token that the order also gets as `customer_id`:

| Row               | Columns                  | Where it is written                                                       |
| ----------------- | ------------------------ | ------------------------------------------------------------------------- |
| The order         | `createdBy`, `updatedBy` | `OrdersRepository.createHeld`                                             |
| Its seat          | `createdBy`, `updatedBy` | The same call, inside the write of the order                              |
| The seat it holds | `updatedBy`              | `SeatsRepository.setStatus`, which gets it as a parameter, like the state |

The text of the 409 goes into `ERROR_MESSAGES`, like every fixed text of an error (ADR 0005).

### The lock

```sql
SELECT seats.id, seats.row, seats.number, seats.status, sections.name, sections.price
FROM seats JOIN sections ON sections.id = seats.section_id
WHERE seats.id = ANY(…) AND sections.event_id = …
ORDER BY seats.id
FOR UPDATE OF seats
```

This is the query of the design (§4). It is written for a list, so TASK-028 only has to allow more IDs. What must not change without a reason:

- **The state is checked after the query, not in its `WHERE`.** A seat that was taken while the request waited would otherwise be missing from the result, and the customer would get a 404 instead of a 409.
- **`OF seats`** leaves the section unlocked. Without it, two customers who want two seats of one section wait for each other.
- **The transaction asks for `READ COMMITTED` itself**, like the role changes of TASK-010. It is the default of Postgres, but an operator can change that. With `REPEATABLE READ`, those who waited get a 500 instead of a 409. The tests run on a database with that default.
- **Nothing inside the transaction uses a second connection.** Every query goes through the `tx` that is passed on. Ten holds that each need one more connection would wait for each other until all fail; the test with 100 requests would show it.

If the index refuses an order although the lock let it through, the lock has a mistake. The customer gets a 500, nothing is stored, and the error is in the log. It is deliberately not turned into a 409, which would hide the mistake.

### Which module does what

- **`seats` locks and changes seats**, and nobody else does. `SeatsService.hold` is the one function that Phase 2 replaces for its other variants (design, §4).
- **`seats/seat-status.ts` has the one function that decides about a change of a seat.** This story allows `available` → `held` and refuses everything else. It names every state, so a new one does not compile until someone decides about it.
- **`booking` opens the transaction**, in the service, because the work of two modules happens in it.
- **`events` stays as it is.** "Publish an event" (TASK-027), which is written at the same time, changes only that module.

### An answer of its own

`CustomerOrder` is what a customer sees of their order. TASK-030 returns the same form.

- **`CustomerOrder` and `CustomerOrderSeat`, not `Order` and `OrderSeat`**: the generated Prisma types already have the short names.
- **`row` and `number` are missing for a standing place**, not empty or null, like `seats` in the seat map. No such seat can be in an order before TASK-035, but clients have to expect it from the start.
- **No `Location` header**, because `GET /orders/{orderId}` arrives with TASK-030.

### Rejected

- **One `UPDATE … WHERE status = 'available'`** without a lock before it: shorter for one seat. But it cannot tell a missing seat from a taken one, and with several seats (TASK-028) it locks them in any order, so two customers could block each other.
- **Only the unique index, without a lock**: also sells a seat once. But the customers who lose get an error of the database that has to be translated, and with a single guard, one mistake is enough to sell a seat twice.
- **Answering a repeated request with the order that exists**: friendly after a lost answer. But the API cannot tell a repeat from a second attempt without a key, and the design leaves that to Phase 2.

## Contract

[contracts/openapi.yaml](contracts/openapi.yaml) adds `POST /orders`, the tag `orders` and the schemas `CreateOrderRequest`, `OrderStatus`, `CustomerOrder` and `CustomerOrderSeat`. It reuses `Money` and the shared error answers. No operation that exists changes.

The file is a copy of the shared contract of today with these additions. Only the additions go into the shared file, because TASK-027 changes that file as well.

`seatIds` allows exactly one entry. TASK-028 raises the limit, which breaks no client.

The contract check has no login yet, so it reaches the 401 and the errors of a broken body. TASK-034 adds a customer and an event with free seats.

## What was checked

In a scratch folder with the installed Prisma and Zod, and against a throwaway Postgres 18. The connection settings were those of the API, with 10 connections. Each request read the event and then ran the transaction above, without HTTP.

| Question                                                                    | Result                                                                                        |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Does Prisma generate the index with its condition?                          | Yes, and Prisma sees no difference after the migration has run                                |
| 100 requests for one seat, 5 rounds                                         | Each time 1 order and 99 refusals. The last answer came after 123 to 242 ms                   |
| 1,000 requests for one seat                                                 | 1 order and 999 refusals; the last answer after 1.2 s                                         |
| 100 requests for 100 seats of one section                                   | 100 orders; the last answer after 259 ms                                                      |
| 100 requests without the lock, with the index                               | 1 order. 9 requests got as far as the index, which refused them                               |
| 100 requests without the lock and without the index                         | **10 orders for one seat**                                                                    |
| 100 requests on a database that defaults to `REPEATABLE READ`               | With the level set by the transaction: 99 refusals. Without: 9 of them are errors of Postgres |
| Does someone who wants the seat next to a locked one wait?                  | No, 16 ms. Without `OF seats`: until the lock is gone                                         |
| Does the index refuse a second order, and accept one after a release?       | Yes, both                                                                                     |
| Are the request schema and a seat without a row tied to the contract types? | Yes, both compile                                                                             |

Again on 2026-12-30, with the tables of today, the audit columns and the nested write above:

| Question                                                                 | Result                                                                                                       |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| Does the migration apply after those on `main`?                          | Yes, and Prisma then sees no difference. The four audit columns are the last ones in both tables             |
| Do all three rows name the customer?                                     | Yes. The seat keeps who created it and when                                                                  |
| 100 requests for one seat, 5 rounds                                      | Each time 1 order and 99 refusals. The last answer came after 206 to 258 ms, about as long as before         |
| 100 requests for 100 seats of one section                                | 100 orders; the last answer after 219 ms                                                                     |
| Does the stored time have whole milliseconds?                            | Yes, in all 106 orders. A row that SQL inserted without a time had microseconds, so the check does notice it |
| Does the database refuse a second order, and the same seat twice in one? | Yes, both. After a release it accepts a new order                                                            |

**Not checked before the approval**: the same through HTTP, with the token and the validation. The first test of AC-26.2 shows it.

## Tests

| AC      | Test                                                                                      | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-26.1 | `test/booking/hold-seat.int-spec.ts`, `src/booking/customer-order.spec.ts`                | 201 with exactly the listed fields, so no audit column but the time of the order. The stored order with its customer and price, a stored time with whole milliseconds, and a seat map that shows this seat as held and the next one as available. The order, its seat and the held seat name the customer; the held seat keeps who created it, and the next seat is unchanged. IDs in upper case. While another transaction has the lock on the seat next to it, a hold succeeds and the seat map can be read. Unit: a seat without a row and a number comes back without both fields (FR-010) |
| AC-26.2 | `test/booking/hold-seat.int-spec.ts`                                                      | 100 customers ask for one seat: one 201, 99 times 409 `SEAT_UNAVAILABLE`, one stored order that belongs to the customer who got the 201, and a seat map that shows the seat as held (SC-001)                                                                                                                                                                                                                                                                                                                                                                                                   |
| AC-26.3 | `test/booking/hold-seat.int-spec.ts`, `src/seats/seat-status.spec.ts`                     | The same customer and another one ask for a held seat: 409, and still one order. The database refuses a second row for the seat, and accepts one once the first is released. A seat that says `available` although an order has it, as a mistake in the lock would leave it: 500, no new order, and the state of the seat is as before (FR-003, FR-004). Unit: every pair of states                                                                                                                                                                                                            |
| AC-26.4 | `test/booking/hold-seat.int-spec.ts`                                                      | An unknown event, a draft with its own seat, an unknown seat, and a free seat of another event: four times the same 404 except for the correlation ID. No order, and the seats stay available                                                                                                                                                                                                                                                                                                                                                                                                  |
| AC-26.5 | `test/booking/hold-seat.int-spec.ts`                                                      | An organizer and an admin, each with a valid and an invalid body: 403. No token and a broken token: 401. No order, and the seat stays available                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| AC-26.6 | `test/booking/hold-seat.int-spec.ts`, `src/common/validation/validation-messages.spec.ts` | An empty object names both fields. An ID that is none, a text instead of a list, no seat, two seats, and a `customerId` in the body: each is named and not repeated. A seated and a standing seat of an event sold by section: 400 for `seatIds`. No order, and the seats stay available. Unit: a row for the text of a list                                                                                                                                                                                                                                                                   |

- **The test of 100 requests does not depend on luck.** The test locks the seat itself, sends all requests, waits until Postgres shows 10 transactions that wait for the lock, as many as the API has connections, and lets go. So 10 requests really compete for the seat, and the other 90 for a connection. Without the lock in our code, several requests then get as far as the order every time. It is written before the code and must fail first.
- **The test has no limit on the time.** A request that waits longer than 2 seconds for a connection gets a 500, and the test fails for it already. SC-002 is measured by hand on the finished code, and the result goes into the pull request.
- **The 100 customers are put into the database**, and the test signs their tokens with the service of the API. Registering and logging them in would hash 200 passwords, and TASK-033 does it from the outside.
- **Rows that a test puts into the database name the test user** of TASK-042, never the customer. So a hold that forgets to name the customer is noticed.
- **The last test of the file counts** that no refused request of the whole file left an order or a held seat (SC-003).
- Every error goes through `expectProblem` of feature 006. Events and seats come from the helpers of TASK-023 and TASK-024.
- **No other audit column can appear in the answer**, because the test of AC-26.1 compares all of it. So the test of AC-42.7, which calls the operations of its time, stays as it is.
- The check of the public operations (AC-09.6) covers the new operation without a change.
- For the edge cases of a database that stalls or cannot be reached, `stalled-database.int-spec.ts` and `public-operations.int-spec.ts` test the limits and the 500 that every operation has.

## Project Structure

```text
packages/contracts/openapi.yaml                # + POST /orders
apps/api/prisma/
├── schema/
│   ├── schema.prisma                          # + partialIndexes
│   ├── order.prisma                           # Order, OrderStatus
│   ├── order-seat.prisma                      # OrderSeat
│   └── seat.prisma                            # + the relation to its orders, no new column
└── migrations/<timestamp>_orders/
apps/api/src/
├── app.module.ts                              # + BookingModule
├── common/errors/error-messages.ts            # + the text of the 409
├── common/validation/validation-messages.ts   # + three texts, + .spec.ts
├── common/money.ts                            # an amount in VND, from seats/seat-map.ts
├── seats/
│   ├── seat-status.ts                         # which change of a seat is allowed, + .spec.ts
│   ├── seats.service.ts                       # + hold
│   └── seats.repository.ts                    # + the lock and the new state
└── booking/
    ├── booking.module.ts
    ├── orders.controller.ts
    ├── orders.schemas.ts                      # the request
    ├── orders.service.ts                      # the event, the transaction
    ├── orders.repository.ts                   # the insert
    └── customer-order.ts                      # from rows to the answer, + .spec.ts
apps/api/test/
├── support/booking.ts                         # customers with a token, without a login
└── booking/hold-seat.int-spec.ts
README.md                                      # the status line
```

## When the code starts

Take in the latest `main` first. The code of this story was written before TASK-042 and TASK-012 were merged, and it has to adapt to both: the tables, the user of every write, and the text of the 409. The migration gets a timestamp newer than every migration on `main`. The helper `test/support/locks.ts` is on `main` already.

- **TASK-027** (publish an event) is open at the same time. It changes `events`, the shared contract and maybe the README. This story only calls `EventsService.getPublished`. If TASK-027 changes what that function returns, the two have to be compared before the merge.

`docs/tasks.md` and `openapi.yaml` keep the additions of all sides.

## Risks

- **The preview feature `partialIndexes` can change with a new version of Prisma.** The index in the database stays. The test that the database refuses the second row fails if a later migration ever drops it.
- **An operation that forgets `@Roles()`** is open to every logged-in user, and no check finds it (plan of TASK-010). AC-26.5 is the criterion for this one.
- **Code that writes `seats` or `order_seats` past `SeatsService.hold`** goes around the lock. Only review guards that (ADR 0009). The index still refuses a second order.
- **One seat that everyone wants keeps all 10 connections busy**, and other requests of the API wait for them. 100 requests took about 0.2 seconds. Phase 2 measures this under load and compares the locking variants.
