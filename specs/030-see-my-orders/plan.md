# Implementation Plan: US-30 See my orders

**Branch**: `feature/030` | **Date**: 2026-12-30 | **Spec**: [spec.md](spec.md)

## Summary

Two operations that only read: `GET /orders` lists the caller's orders page by page, and `GET /orders/{orderId}` returns one of them. `booking` reads the orders with their prices, and asks `seats` for the section, row and number of the seats. The rules for pages move from `events` to a shared folder, because both lists use them.

**The code starts only after TASK-028 is on `main`** and this branch is rebased onto it, also if the spec is approved before that. See [When the code starts](#when-the-code-starts).

## Technical Context

**Language/Version**: TypeScript 6.0 on Node.js 26

**Primary Dependencies**: NestJS 12.6, Prisma 7.10, Zod 4. Nothing new.

**Storage**: PostgreSQL 18. No migration: the index on customer, time and ID came with TASK-026.

**Testing**: Jest 30, Supertest 7, Testcontainers 12

**Performance Goals**: a page of 100 orders in less than 200 ms for a customer with 10,000 orders (SC-003).

**Scale/Scope**: about 23 files and 480 added lines, about 90 of them for the contract, 130 for code and 260 for tests. Moved lines don't count. That is inside the size guide.

## Constitution Check

| Principle                           | Result | Why                                                                                                                           |
| ----------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------- |
| I. Spec first                       | ✅     | No code before gate 1, and none before TASK-028 is merged. "What was checked" used a throwaway database and script.           |
| II. Contract-first                  | ✅     | Both operations go into the shared contract first, and the answers are tied to the generated types.                           |
| III. Every AC is tested             | ✅     | See "Tests".                                                                                                                  |
| IV. Correctness before performance  | ✅     | Nothing is sold or changed here.                                                                                              |
| V. Evolve in stages                 | ✅     | Postgres only. `booking` asks the service of `seats`, as ADR 0009 requires; Phase 5 keeps both in one service.                |
| VI. Explicit state machines         | ✅     | No state changes.                                                                                                             |
| VII. Reliable messaging             | –      | None before Phase 4.                                                                                                          |
| VIII. Observability is part of done | ⚠️     | Every request has its line with the correlation ID. No traces or metrics yet: see Complexity Tracking.                        |
| IX. Simplicity                      | ✅     | No filter, no total, no short form of an order.                                                                               |
| Security                            | ⚠️     | Every query asks for the customer from the token, and every parameter is checked. No rate limit yet: see Complexity Tracking. |

### Complexity Tracking

| Deviation                                                                          | Why                                                                                        | Simpler alternative rejected because                                                                  |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| SEC-API-001: no rate limit                                                         | As in feature 026: limits arrive with Redis in Phase 2. Nothing is deployed before Phase 8 | A limit in memory would need a technology that is not in the tech stack, and Phase 2 would replace it |
| Principle VIII: no traces or metrics, only structured logs with the correlation ID | The roadmap brings OpenTelemetry, Prometheus and Grafana in Phase 7                        | They would come ahead of their phase (Principle V)                                                    |

## Design

### Whose orders

- **Both operations need a login and have no `@Roles()`**, on purpose: a customer who becomes an organizer keeps their orders (design, §5). Everywhere else a missing `@Roles()` is a mistake, so AC-30.5 tests it.
- **The customer is part of every query.** `OrdersRepository.findOwn(customerId, orderId)` finds nothing for an order of someone else, just as for an unknown ID, and both get the same `NotFoundException`. No code has to remember to compare the owner.
- **The customer comes from the access token** through `@CurrentUser()`. There is no parameter for it, and an unknown one gets a 400.

### Where the seats are

`order_seats` has the ID of each seat and its price. The answer also needs the name of the section, the row and the number, which are in the tables of `seats`. The design assumed that this story leaves `seats` alone (§7). That does not work, so this commit corrects it.

`SeatsService` gets one new function, `findLocations(seatIds)`. It returns the ID, the section name, the row and the number of each seat, sorted by section name, row position, number and ID.

- **It reads without a lock.** Sections and seats never change after they are created (design, §2), apart from their status, which it does not return.
- **It returns no price**, so the price of the section cannot end up in an order by mistake (FR-004).
- **The database sorts**, for the reason in the [plan of feature 028](../028-hold-several-seats/plan.md#the-lock): JavaScript compares names by other rules. The ID at the end gives standing places, which have neither row nor number, a fixed order.
- **One call for the whole page**, with at most 1,000 IDs. `booking` then gives each order its seats and keeps their order. One seat can belong to several orders of a page, if it was held again after a cancellation, so the seats are looked up for each order and not the other way round.

`booking` adds the price from `order_seats`, and `toCustomerOrder` of feature 026 builds the answer as before.

A page takes 4 small queries, however many orders it has: the orders, their seats, and the seats with their sections. They need no transaction: the only thing that can change in between is the status of an order, and that is read once.

Rejected:

- **A join from `order_seats` to `seats` and `sections` inside `booking`**: shorter, and Prisma offers the relation. But a module reads only its own tables ([ADR 0009](../../docs/adr/0009-module-boundaries.md)).
- **A copy of the section name, row and number in `order_seats`**, like the price: needs no call. But it needs a migration, stores the same text again for every order, and the new columns would stand behind the audit columns, which have to be the last ones ([ADR 0011](../../docs/adr/0011-id-and-audit-columns-in-every-table.md)).
- **The seat map that `seats` already offers**: up to 5,000 seats to find one, and none at all in an event sold by section.

### Pages

The rules are those of [feature 023](../023-browse-events/plan.md#pages): one entry more than the page holds tells whether there is another page, and the cursor is the time and the ID of the last entry. Only the direction is new: newest first, and the higher ID first between equal times. The index of feature 026 is read backwards.

- **`common/paging/` gets the code**, as feature 023 planned: the cursor, the check of `limit` and `cursor`, and the function that cuts the page. `events` uses it from there and keeps its behaviour. Its tests move along and keep their AC codes.
- **In the list of orders, a cursor with the year 0 gets a 400.** Postgres has no such year, so it would be a 500 here (see below), and no answer ever holds one (AC-30.3). The list of events keeps its own rule: everything in the past, the year 0 too, counts as "from the beginning" there and never reaches the database (AC-23.3).
- **A cursor holds whole milliseconds, and so does every order.** The column could keep microseconds, and the cursor would then skip orders without a sign (see below). But only Prisma writes orders, and it sends whole milliseconds, which a test of AC-26.1 checks on the stored row. So the cursor has the full precision of the values, as the design demands. SQL that inserts orders by hand has to do the same.
- **The cursor is not signed and not bound to a customer.** Someone else's cursor only chooses where a page of your own orders starts.

### Rejected for the operations

- **A `Location` header for `POST /orders`**, now that an order has an address: no other operation that creates something sends one, and the answer has the ID.
- **The name of the event in each order**: `events` would have to be asked for up to 100 events for each page, by a new function. A client can do it only for what it shows. A later story can add the field without breaking a client.

## Contract

[contracts/openapi.yaml](contracts/openapi.yaml) adds `GET /orders`, `GET /orders/{orderId}` and the schema `OrderPage`. The list uses the parameters `Limit` and `Cursor` of feature 023, and both return the `CustomerOrder` of feature 026. The only other change is a sentence in `CustomerOrder.seats`: a cancelled order still lists its seats.

The file is the [proposal of TASK-028](https://github.com/daonamthuan/stage-pass/pull/48) with these additions, because that is what `main` will have when this code starts. Only the additions go into the shared file.

The contract check has no customer yet, so it reaches only the 401 of both. TASK-034 adds one.

## What was checked

With a throwaway Postgres 18 with the migrations of `main`, and a script with the installed Prisma and Zod; no project code but the generated client. The database had 20,000 orders with 10 seats each. One customer had 10,000 of them, always 10 at the same moment.

| Question                                                              | Result                                                                                                                   |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Do the pages of 100 and of 7 return all 10,000 orders once, in order? | Yes, the same IDs in the same order as one query for all of them                                                         |
| Is the index used, also backwards?                                    | Yes. The first page reads 101 orders. A page reads 135 on average, and 1,209 at most, when few orders are left           |
| How long does a page of 100 take, without HTTP?                       | About 15 ms for the orders with their prices, for the first page and near the end, and 25 to 30 ms for their 1,000 seats |
| A cursor with the year 0                                              | Zod accepts it, and **Postgres fails with "date/time field value out of range"**, which would be a 500                   |
| Does Prisma write whole milliseconds?                                 | Yes                                                                                                                      |
| 8 orders that SQL inserted with microseconds, in pages of 2           | **Only 2 of them arrive**                                                                                                |

**Not checked before the approval**: the same through HTTP, and together with the code of TASK-028.

## Tests

In the new file `test/booking/see-orders.int-spec.ts`, unless another file is named. Orders with a chosen time, status or customer are put into the database.

| AC      | What the test does                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-30.1 | An order made through `POST /orders`, with seats of two sections, looks in the list exactly like that answer. A cancelled order whose seat is held again in a newer one, an order of an event that has started, and one with a price that differs from its section: all there, the newest first. The orders of another customer are not. An order with five standing places has neither row nor number. Someone without orders gets an empty list |
| AC-30.2 | Seven orders, four of them at the same moment: with every page size from 1 to 7, the pages together are the whole list (SC-001). A new order in between changes nothing for the pages after it. With the cursor of another customer's list or of the events, only the caller's own orders come. 21 orders: 20 by default. `src/common/paging/page-query.spec.ts`: 20 by default, 1 and 100 are accepted                                           |
| AC-30.3 | Page sizes 0 and 101, a cursor that is none, one with the year 0, a `customerId` as a parameter, all of them at once, and `abc` as the ID of an order: each is named and none repeated. `src/common/paging/page-cursor.spec.ts`: the cases of AC-23.4                                                                                                                                                                                             |
| AC-30.4 | An order by its ID, also in upper case: as in the list. An unknown ID, and the order of someone else, asked for by a customer, an admin and the organizer of its event: the same 404 without the correlation ID                                                                                                                                                                                                                                   |
| AC-30.5 | Someone with orders asks again with the role organizer and then admin: the same list and order. No token and a broken token: 401 from both operations, also with a wrong parameter                                                                                                                                                                                                                                                                |

- Every error goes through `expectProblem` of feature 006.
- **The last test of the file** searches every answer for the orders of other customers (SC-002), except the answers to those customers themselves.
- **`browse-events.int-spec.ts` stays as it is** and shows that the move changes nothing for events.
- For a database that cannot be reached, `public-operations.int-spec.ts` and `stalled-database.int-spec.ts` test the 500 and the limits that every operation has.
- **SC-003 is measured once, by hand**, on the running API with 10,000 orders. The result goes into the pull request.

## Project Structure

```text
packages/contracts/openapi.yaml                # + GET /orders, GET /orders/{orderId}
apps/api/src/
├── common/paging/
│   ├── page-cursor.ts                         # from events/event-cursor.ts, + .spec.ts
│   ├── page-query.ts                          # limit and cursor, from events/events.schemas.ts, + .spec.ts
│   └── page.ts                                # cuts the page, from events/events.service.ts
├── events/                                    # controller, schemas, service and repository use common/paging
├── seats/
│   ├── seats.repository.ts                    # + the locations
│   └── seats.service.ts                       # + findLocations
└── booking/
    ├── orders.controller.ts                   # + list, getOne
    ├── orders.schemas.ts                      # + the ID of an order, and no year 0
    ├── orders.service.ts                      # + the page, the 404, the seats of each order
    ├── orders.repository.ts                   # + findOwnPage, findOwn
    └── customer-order.ts                      # + the type of a page
apps/api/test/
├── support/booking.ts                         # + puts an order into the database
└── booking/see-orders.int-spec.ts
README.md                                      # the status line
```

## When the code starts

**After TASK-028 is on `main`.** Its [spec](https://github.com/daonamthuan/stage-pass/blob/af3bd069f774b424c639b485e4adf96ed8a4dba7/specs/028-hold-several-seats/spec.md) is approved, but its code is not merged. It changes the same files of `booking` and `seats`, and it brings orders with several seats and their order in the answer, which FR-003 relies on. Links from here to `specs/028-hold-several-seats/` work from then on.

1. Rebase this branch onto the `main` that has TASK-028.
2. Compare: does `CustomerOrder` still look as in this contract, and does the hold still sort seats by section name, row position and number?
3. If the rebase changes nothing in this spec, the approval stays valid. If it does, the owner approves again before any code.

**TASK-029 (add a section) can be open at the same time.** Both add to `seats`: TASK-029 writes new sections, and this story adds one read. Neither changes a function of the other, so a rebase solves it. That is an exception to "one open story per module". The design planned these two side by side because it expected no change to `seats` here; this commit gives the new reason there. Should the two get in each other's way, this story waits.

## Risks

- **The seats of an answer are sorted in two places**, in the hold and here. The test of AC-30.1 compares both answers, so they cannot drift apart unnoticed.
- **TASK-035 sells standing places**, which the hold sorts only by section name, so their order is open there. It should add the ID, as here, or FR-003 does not hold for them.
- **A later job that writes orders with SQL** could store microseconds, and orders would be missing from the list. The comment at the cursor says it.
