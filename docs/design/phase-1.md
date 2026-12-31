# Phase 1 design: booking on a monolith

- **Status**: Approved by the owner in the chat on 2026-12-24, with the decisions in [§8](#8-decisions). Changed by TASK-024: sections are seated or standing ([ADR 0010](../adr/0010-standing-and-seated-sections.md)), and by TASK-042: every table has an ID and four audit columns ([ADR 0011](../adr/0011-id-and-audit-columns-in-every-table.md))
- **Date**: 2026-12-24
- **Roadmap**: [Phase 1](../../specs/roadmap.md#phase-1--booking-on-a-monolith--v020)

This document holds only what several stories share. Each story's `plan.md` designs its own columns, indexes and request formats within it. A story that proves something here wrong changes it in its spec commit.

**Milestone**: 100 customers ask for the same seat at the same moment, and exactly one gets it.

## 1. Modules and tables

| Module    | Owns the tables         | Does                                                                          | Calls             |
| --------- | ----------------------- | ----------------------------------------------------------------------------- | ----------------- |
| `events`  | `events`                | Creates, publishes and lists events                                           | –                 |
| `seats`   | `sections`, `seats`     | Adds seats with prices, shows the seat map, and is the only one to lock seats | `events`          |
| `booking` | `orders`, `order_seats` | Holds seats for an order, cancels and shows orders                            | `events`, `seats` |
| `layouts` | `layouts`               | Keeps the drawing of each event                                               | `events`, `seats` |

- **A table is read and written only by its own module.** Other modules call its service. When `booking` holds a seat, it opens the transaction and hands it to `seats`, so the order and the seat change together or not at all.
- **Phase 5 splits along these lines.** `events` becomes event-service. `seats` and `booking` go to booking-service together, because one transaction covers both. `layouts` goes with them, because it checks which sections and seats exist. So services only ask in one direction: booking-service asks event-service.
- **No foreign key crosses a line of that split.** `seats` and `booking` use normal foreign keys between their own tables. The access token proves who the organizer or customer is, `events` is asked for the event, and nothing deletes users or events in Phase 1. TASK-023 records the module boundaries and this rule in an ADR.

## 2. Entities

Only the columns that several stories rely on are shown. Every table also has `created_at`, `created_by`, `updated_at` and `updated_by`, and every write names its user ([DB-TABLE-001](../coding-standards.md#db-table-001-every-table-has-an-id-and-four-audit-columns), [DB-WRITE-001](../coding-standards.md#db-write-001-every-write-names-its-user)). The diagram shows them only where a story uses them for something else.

```mermaid
erDiagram
    events ||--o{ sections : "has (no foreign key)"
    sections ||--o{ seats : contains
    events ||--o{ orders : "is booked by (no foreign key)"
    orders ||--|{ order_seats : lists
    seats ||--o{ order_seats : "appears in"
    events ||--o| layouts : "is drawn as (no foreign key)"
    events {
        uuid id PK
        uuid organizer_id "users.id"
        text name
        text venue
        timestamptz starts_at
        event_status status "draft, published"
        selling_mode selling_mode "by_seat, by_section"
        int max_seats_per_order "set by the organizer"
    }
    sections {
        uuid id PK
        uuid event_id
        text name
        int price "of every seat in it"
        seating_type seating_type "seated, standing"
    }
    seats {
        uuid id PK
        uuid section_id FK
        text row "label: A to Z, AA, AB, …; empty if standing"
        int row_position "1 is the front row; empty if standing"
        int number "empty if standing"
        seat_status status "available, held"
    }
    orders {
        uuid id PK
        uuid customer_id "users.id"
        uuid event_id
        order_status status "held, cancelled"
        timestamptz created_at
    }
    order_seats {
        uuid id PK
        uuid order_id FK
        uuid seat_id FK
        int price "copied when held"
        timestamptz released_at "empty while the order has the seat"
    }
    layouts {
        uuid id PK
        uuid event_id "unique"
        json drawing "shapes and positions, see below"
    }
```

Constraints that the database enforces:

- **A seat has at most one row in `order_seats` that is not released.** This unique index is the second guard behind the lock: if locking code is ever wrong, the database refuses the second sale instead of storing it. It stays in place for the other locking variants of Phase 2. Prisma generates it from the schema, with the preview feature `partialIndexes`. TASK-026 turns that on and tests that the database itself refuses the second row.
- A section name is unique within its event, and a row and number are unique within their section. A seat appears only once in an order, and an event has at most one layout.

Constraints that TASK-029 enforces, because it is the only story that writes these rows and Prisma cannot generate a `CHECK` ([DB-MIG-001](../coding-standards.md#db-mig-001-migrations-are-generated-by-prisma)):

- A seat has a row, a row position and a number, or none of the three. Position and number start at 1.
- A price is a whole number above 0.

Rules that keep it simple:

- **A section is seated or standing, and a standing place is a seat without a row and a number.** It has the same states and the same lock, and it may be in one active order only, so the guarantee is the same. Below, "seat" means both, unless it says otherwise. Only an event sold by section can have standing sections ([ADR 0010](../adr/0010-standing-and-seated-sections.md)).
- **A section is the ticket type**: every seat in it has the same price. The organizer names the section, its price and the number of seats in each row, front row first. Rows can have different lengths. The API creates the seats A1, A2, … So the request stays small. For a standing section, they give the number of places instead of the rows.
- **Only the rows of `seats` say how many places a standing section has.** Nothing in the database would notice places that were added twice. So TASK-029 adds a section and all its seats in one transaction, never adds any to a section that exists, and tests the exact number.
- **Sections, seats and prices never change after they are created.** An organizer who made a mistake leaves that draft unpublished and creates a new event. More sections can be added at any time.
- **Every event can have its own layout, in any shape.** It holds an outline for each section, as a list of points, so a section is not limited to rectangles or circles. In an event sold by seat it also holds a position for each seat. Labelled shapes such as the stage can be added.
- **The layout is only a drawing.** It cannot add or remove a seat, and it says nothing about price or availability. So the organizer can draw it again at any time, also while seats are being sold.
- **It names a section by its name and a seat by its row and number**, which the organizer chose and which never change. So a draft can be drawn without reading it first. When it is saved, it has to show every section exactly once, and every seat if the event is sold by seat.
- **It is optional.** An event can be published and sold without one. A client lists every section that the layout does not show, for example one that was added later.
- **It is numbers and short texts, never SVG or HTML**, so a browser can draw it safely. TASK-031 limits the points, shapes, texts and coordinates, refuses unknown fields, and keeps the request at 1 MB or less.
- An order takes seats of one event only, and keeps the price that applied when it was made.
- **The organizer decides how an event is sold**, when creating it. With `by_seat`, customers pick exact seats on the map. With `by_section`, for large events, they choose a section and a number of seats, and the API picks the seats. Either way an order holds rows of `seats`, so both share the same tables and the same guarantee.
- **The organizer also sets the most seats one order may take**, from 1 to 10.
- **Limits**: 5,000 seats for an event sold by seat, because the whole map is one answer (about 0.5 MB), which every refused client reads again. 50,000 for an event sold by section, whose answer never lists seats. 200 sections for every event, and 100 characters for the name of a section, because the same answer lists all of them. TASK-029 also sets a limit of seats per section, and shows that the largest one is created well within the 4 seconds that a transaction may take (§4). It measures this with the audit columns: with them, adding seats takes about half as long again.

## 3. States

### Event

| From    | To          | When                    | Story    |
| ------- | ----------- | ----------------------- | -------- |
| –       | `draft`     | An organizer creates it | TASK-025 |
| `draft` | `published` | Its organizer publishes | TASK-027 |

Publishing a published event changes nothing and returns it. A draft may be published without sections, which can follow later, and also after its start time: it is then neither listed nor sold.

`published` is final in Phase 1, and the start time never changes. So `booking` may check the event before it opens its transaction, without a lock. A later story that withdraws or moves an event has to revisit this.

### Seat

| From        | To          | When                                | Story    |
| ----------- | ----------- | ----------------------------------- | -------- |
| –           | `available` | Its section is added                | TASK-029 |
| `available` | `held`      | An order takes it                   | TASK-026 |
| `held`      | `available` | The order is cancelled              | TASK-032 |
| `held`      | `available` | The hold expires                    | Phase 2  |
| `held`      | sold        | The order is paid; Phase 6 names it | Phase 6  |

### Order

| From      | To                | When                                        | Story             |
| --------- | ----------------- | ------------------------------------------- | ----------------- |
| –         | `pending`         | A customer asks for seats                   | TASK-026          |
| `pending` | `held`            | All seats are locked and free               | TASK-026          |
| `pending` | `cancelled`       | A seat is taken: not stored in Phase 1 (§8) | –                 |
| `held`    | `cancelled`       | The customer cancels; the payment fails     | TASK-032; Phase 6 |
| `held`    | `expired`, `paid` | The hold expires; the payment succeeds      | Phases 2, 6       |

- `pending` exists only while the transaction runs. It is never stored or returned, so the database and the contract know only `held` and `cancelled`.
- **A hold does not expire in Phase 1.** The API therefore promises no end time. Phase 2 adds it together with the state `expired`.
- Cancelling a cancelled order changes nothing and returns the order as it is.
- Each module has one function per state machine that decides whether a change is allowed. Every other change is refused, and nothing else writes a status.

## 4. Holding seats

1. Check that the event is published and has not started.
2. Open a transaction and lock the seats: `SELECT … FROM seats JOIN sections … WHERE seats.id IN (…) ORDER BY seats.id FOR UPDATE OF seats`.
3. Then check what came back. If a seat does not exist in this event (`404`) or is not `available` (`409`), roll back. Nothing is stored and no seat is held. If a seat is taken and the event has started by now, the answer is that of step 5.
4. Set the seats to `held`, and insert the order and its seats.
5. Check the start time once more, then commit. If the event has started by now, roll back and answer `409 EVENT_ALREADY_STARTED`.

**In an event sold by section**, the API picks the seats:

1. Check the event as above, and that the section belongs to it (`404`). Sections never change, so this needs no lock.
2. Open a transaction and take the first free seats, from the front row on: `SELECT … FROM seats WHERE section_id = … AND status = 'available' ORDER BY row_position, number LIMIT n FOR UPDATE OF seats SKIP LOCKED`.
3. If there are fewer than asked for, roll back and answer `409`. Otherwise go on with steps 4 and 5 above.

- `SKIP LOCKED` passes over seats that another request is taking right now, so customers of one section do not queue behind each other.
- Customers do not see in advance which seats they get. The order that comes back names them. They are often next to each other, without a promise.
- **A standing section uses the same query.** Its places have no order, so any free ones will do, and the order that comes back names only the section.
- **The query needs an index in its order**, on section, status, row position and number, which TASK-024 adds. Without it, every hold sorts all free seats of the section: on a throwaway database with 50,000 of them, about 370 holds per second instead of 3,500.
- **Two requests can each lock some of the last seats and both be refused**, although there were enough for one of them. No seat is lost, and a later try can succeed. With one seat per order, every free seat is sold. With more, the test of TASK-035 checks that no seat is held twice, not how many orders win.

**From the start of an event on, every hold is refused**, also one that was sent in time but had to wait. That is why step 5 comes after all waiting. It reads the clock of the database, the same for every instance of the API, with `clock_timestamp()`: `now()` would return the time at which the transaction began.

Rules for every transaction that touches an order or a seat, also in later phases:

- **Lock order: first the order row, then its seats sorted by ID.** Two customers who want the same seats in a different order then queue. Otherwise they could block each other until Postgres ends one of them with an error, a `500` for that customer. A plain `UPDATE` of several seats locks them in any order, so it always comes after this lock. A hold has no order row to lock yet: it inserts one after the seats, and nobody else can wait for that. The hold by section is the one exception to sorting by ID: it never waits for a seat, so its order cannot block anyone.
- **Only seat rows are locked, never their section** (`OF seats`). Otherwise every hold in a section would wait for every other, and two holds across two sections could block each other in the same way.
- **One transaction changes one order.** A job that expires many orders uses one transaction for each, because the lock order holds only within one order.
- **Isolation stays at Postgres' default, Read Committed.** A waiting request then sees the new state of the seat after the lock is released and answers `409`. At a stricter level it would fail with a database error.
- **Nothing inside the transaction waits for anything but its own connection.** No other system, and no query through a second connection: ten holds that each need one more would use up the pool and all fail.
- **Postgres ends a stalled transaction itself**, after 4 seconds (TASK-021). Without that limit, a stalled transaction can hand its open connection to the next request. That request is answered as a success and its write is lost: a customer would see a hold that does not exist, and the seat could be sold again. So no transaction here may need more than a small part of those 4 seconds, waiting for a lock included.

All locking is behind one function of `seats`. The optimistic variant of Phase 2 replaces its inside. The Redis variant has to take a hold before the transaction and release one after the commit, so it also changes the places in `booking` that hold and release seats.

## 5. API rules

| Endpoint                          | Who                       | Story                        |
| --------------------------------- | ------------------------- | ---------------------------- |
| `GET /events`                     | Everyone, without a token | TASK-023                     |
| `GET /events/{eventId}`           | Everyone, without a token | TASK-023                     |
| `GET /events/{eventId}/seats`     | Everyone, without a token | TASK-024                     |
| `POST /events`                    | Organizer                 | TASK-025                     |
| `POST /events/{eventId}/publish`  | Organizer, own event      | TASK-027                     |
| `POST /events/{eventId}/sections` | Organizer, own event      | TASK-029                     |
| `PUT /events/{eventId}/layout`    | Organizer, own event      | TASK-031                     |
| `GET /events/{eventId}/layout`    | Everyone, without a token | TASK-031                     |
| `POST /orders`                    | Customer                  | TASK-026, TASK-028, TASK-035 |
| `GET /orders`                     | Whoever made the orders   | TASK-030                     |
| `GET /orders/{orderId}`           | Whoever made the order    | TASK-030                     |
| `POST /orders/{orderId}/cancel`   | Whoever made the order    | TASK-032                     |

- **Roles are separate**: an organizer or admin cannot hold seats, and an admin cannot act for an organizer. The mission gives each role its own work, and an account has exactly one role. Reading and cancelling an order asks only that it is yours: a customer who becomes an organizer could otherwise never free their seats.
- **What is not yours does not exist.** Someone else's order, someone else's event and a draft that is asked for by anyone all answer `404 NOT_FOUND`. A role that may not use an endpoint at all gets `403 FORBIDDEN`.
- The seat map shows that a seat is held, never by whom.
- **`GET /events/{eventId}/seats` lists the sections**, each with its price, whether it is seated or standing, and `available`: whether at least one seat is free. In an event sold by seat, each section also lists its seats. In an event sold by section it does not, and no answer tells how many are left. A section can become available again when an order is cancelled.
- **The layout is an answer of its own**, because it is large and rarely changes, while the availability is small and is read again and again. Without a layout it answers `404 NOT_FOUND`.
- **A standing place has no row and no number in any answer.** TASK-026 designs the answer for an order so that a seat in it may lack them, although it sells only numbered seats itself. Otherwise TASK-035 would break every client that relies on them.
- `POST /orders` takes the event and a list of seat IDs from the start. TASK-026 allows exactly one seat and TASK-028 as many as the event allows, so TASK-028 breaks no client. TASK-035 adds a second form, a section and a number of seats. The form that does not fit the event, and more seats than the event allows, get `400 VALIDATION_FAILED`.
- **Lists** take `limit` (20 by default, 100 at most) and `cursor`, and return `items` and `nextCursor`. Events come earliest start first, orders newest first, and the ID decides between equal times. The cursor keeps the full precision of the column, so no entry is skipped.
- **Money** is a whole number in the smallest unit of the currency. **Times** are ISO 8601 in UTC.

New error codes. Everything else uses the existing ones ([ADR 0005](../adr/0005-problem-details-error-format.md)) or a code that its story designs.

| Code                    | Status | When                                                                                  | Story              |
| ----------------------- | ------ | ------------------------------------------------------------------------------------- | ------------------ |
| `SEAT_UNAVAILABLE`      | 409    | A seat is taken, or the section has fewer free seats than asked for; nothing was held | TASK-026, TASK-035 |
| `EVENT_ALREADY_STARTED` | 409    | The event has begun, so its seats are no longer sold                                  | TASK-028           |
| `SERVICE_UNAVAILABLE`   | 503    | No database connection was free in time; any operation can answer it                  | TASK-046           |

`SEAT_UNAVAILABLE` does not say which seat or how many are left: the client reads the seat map again. Naming them would need a new field in the error format.

Deviations that the plans of these stories record:

- `Idempotency-Key` and rate limits arrive with Redis in Phase 2. Until then, a customer who repeats a hold after a lost answer gets `409` for their own seat and finds the order with `GET /orders`. In an event sold by section, the repeat makes a second order with other seats: the customer sees both and cancels one.
- Traces and metrics arrive in Phase 7. Until then, `booking` writes one log line per change of an order, from TASK-028 on: order ID, old state, new state and correlation ID.

## 6. The test of 100 requests

TASK-026 proves the rule inside the API's own test suite, with seats and customers put straight into the database. The test of TASK-033 proves it again from the outside, and Phase 5 runs that test unchanged against the split system. So the test:

- **knows only the address of the API and the login of the first admin.** It has no access to the database and imports nothing from `apps/`. A small starter runs the API and passes both in; Phase 5 writes another starter.
- **lives outside `apps/`**, in a package of its own next to `tests/repo`, because Phase 5 splits `apps/api` (§8).
- **creates everything through public endpoints**, with new names in every run: an organizer who is promoted and logs in again, a published event with one section, and 100 customers who are logged in before the race starts.
- **waits until the seat map shows the seat as available before the race, and as held after it.** Behind a cache (Phase 2) or in another service (Phase 5), a change may arrive a moment later.
- **expects** one `201`, 99 times `409 SEAT_UNAVAILABLE`, and nothing else.

What later phases must respect to keep it unchanged:

- `Idempotency-Key` stays optional.
- Rate limits can be configured, because the test sends 100 registrations, 100 logins and 100 holds from one address.

The API has 10 database connections, and a request waits at most 2 seconds for one. During the race, 10 requests queue for the row and 90 for a connection, so TASK-026 measures that all 100 are answered well within that time. Whoever waits longer is told to try again (TASK-046).

## 7. Stories

"Needs" lists what must be on `main` first. The status of each task is in [docs/tasks.md](../tasks.md).

| Task     | Story                                                        | What it adds                                                                                                                                                                     | ACs | Needs                                  |
| -------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- | -------------------------------------- |
| TASK-023 | Browse upcoming events                                       | The list, in pages, and one event. Drafts are hidden, past events are not in the list                                                                                            | 6   | TASK-007                               |
| TASK-024 | See the seat map of an event                                 | Sections with their price, seated or standing, and whether seats are left; the seats too, if they are sold by seat. Its service can also give those of a draft to another module | 6   | TASK-023                               |
| TASK-025 | Create an event as a draft                                   | Name, venue, start time, how it is sold, most seats per order; only organizers                                                                                                   | 6   | TASK-010, TASK-023                     |
| TASK-026 | Hold a seat                                                  | An order with one seat, the lock, the proof with 100 customers; refuses an event sold by section                                                                                 | 6   | TASK-010, TASK-021, TASK-024, TASK-036 |
| TASK-027 | Publish an event                                             | The event appears in the list; the check "this event is mine"                                                                                                                    | 5   | TASK-025                               |
| TASK-028 | Hold several seats at once, or none                          | As many as the event allows, no deadlock, refused once the event has started, the log line per change                                                                            | 6   | TASK-026                               |
| TASK-029 | Add a section of seats with a price                          | Creates the seats row by row, or the places of a standing section; limits and unique names; no standing section in an event sold by seat                                         | 6   | TASK-024, TASK-027                     |
| TASK-030 | See my orders                                                | The list, in pages, and one order                                                                                                                                                | 4   | TASK-026                               |
| TASK-031 | Draw the layout of an event                                  | Save it, draw it again, read it; every section and seat exactly once; a larger request limit for this endpoint only                                                              | 6   | TASK-029                               |
| TASK-032 | Cancel an order and free its seats                           | The seats can be held again, also when both happen at once                                                                                                                       | 5   | TASK-026                               |
| TASK-033 | Prove from the outside that one of 100 requests wins         | The test of §6                                                                                                                                                                   | 3   | TASK-011, TASK-026, TASK-027, TASK-029 |
| TASK-034 | Check the contract as a customer and as an organizer (chore) | Two more logins in the contract check, and a published event with free seats to work on                                                                                          | –   | TASK-013, TASK-026, TASK-027, TASK-029 |
| TASK-035 | Hold seats in a section                                      | A section, seated or standing, and a number; the API picks the seats, and 100 customers never get the same one. Adds an event with both to the contract check                    | 6   | TASK-028, TASK-034                     |
| TASK-042 | Record who created and changed every row, and when           | An ID and four audit columns in every table; every write names its user; one schema file for each model; the API answers as before                                               | 7   | TASK-012, TASK-025                     |
| TASK-046 | Tell clients to try again when StagePass is overloaded       | A 503 with `Retry-After` instead of a 500 for a request that gets no database connection in time                                                                                 | 5   | TASK-006, TASK-028                     |

By module: `events` has TASK-023, TASK-025 and TASK-027; `seats` has TASK-024 and TASK-029; `layouts` has TASK-031; `booking` has TASK-026, TASK-028, TASK-030, TASK-032 and TASK-035. The booking stories except TASK-030 also change `seats`, where the lock is. TASK-042 changes every module that has a table.

- **Reading comes before writing.** TASK-023 and TASK-024 create the tables and only read them; their tests insert the rows. That lets `booking` start without waiting for the organizer's stories. The price: until TASK-027 and TASK-029 are merged, trying TASK-023 and TASK-024 by hand needs a row inserted with SQL.
- **Until TASK-035 is merged**, an event sold by section can be created, published and seen, but not booked.
- **Hold a seat (TASK-026) is the largest story and may reach about 1,000 lines**, above the size guide (§8). The others should stay under 500 in their plan: TASK-006 ended almost half above its own.
- **The contract check needs more logins (TASK-034)**, because TASK-013 logs in only as an admin, who gets `403` from every endpoint for organizers or customers and never has an order. The successful answers would never be compared with the contract.

### What can run at the same time

The rule is **one open story per module**. A row is a round: everything in it can be open together.

| Round | Accounts (Phase 0) | Events, seats and layouts | Booking  | Other              |
| ----- | ------------------ | ------------------------- | -------- | ------------------ |
| 1     | TASK-021           | TASK-023                  |          |                    |
| 2     | TASK-008           | TASK-024                  |          |                    |
| 3     | TASK-009           |                           |          |                    |
| 4     | TASK-010           |                           |          |                    |
| 5     | TASK-011           | TASK-025                  | TASK-026 |                    |
| 6     | TASK-012           | TASK-027                  | TASK-028 |                    |
| 7     | TASK-013           | TASK-029                  | TASK-030 |                    |
| 8     | TASK-020           | TASK-031                  | TASK-032 | TASK-033, TASK-034 |
| 9     | TASK-019           |                           | TASK-035 |                    |

- **The rounds count from now**, with TASK-007 on `main`. Nine is the minimum: four tasks until roles exist, then the five booking stories, which share a module and take turns.
- **Rounds 3 and 4 have one task each.** Creating events and holding seats both check a role, and that check arrives with TASK-010. This is a real dependency, not a matter of planning.
- **Disabling an account (TASK-019)** is a story of Phase 0, but its spec has to say what happens to the orders that account holds, because holds do not expire in Phase 1.
- **Drawing the layout (TASK-031) has a module of its own**, so it can be open next to TASK-032. It only reads which sections and seats exist, which TASK-024 already offers.
- **TASK-029 is in the same round as TASK-030 on purpose**, the only booking story that leaves `seats` alone.
- **TASK-029 needs TASK-027** because both use the check "this event is mine", which TASK-027 adds.
- **TASK-046 can be open next to any story.** It was added on 2026-12-31, after a race on a busy machine ended with a 500. It changes how errors are answered, and no module that has a table.
- **TASK-042 needs a round of its own.** It was added on 2026-12-28. It changes every table and moves every model into a schema file of its own, so no story that writes rows should be open next to it. The owner decided to merge it before TASK-026 and TASK-027, which are written already and adapt afterwards.

Stories in one round share no table. They do share files, always as additions that a rebase solves. `openapi.yaml`, `app.module.ts`, the file with the errors (`problem.exception.ts`) and `docs/tasks.md` need no more than that. Two need a rule:

| File                                     | Who touches it                                                       | Rule                                                                                                                                        |
| ---------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/prisma/schema/`, `migrations/` | TASK-008, TASK-019, TASK-023, TASK-024, TASK-026, TASK-031, TASK-042 | One migration per story. Whoever merges second gives theirs a newer timestamp, so migrations stay in the order in which they reached `main` |
| List of public endpoints                 | TASK-009, TASK-023, TASK-024, TASK-031                               | TASK-009 marks the endpoints that are on `main` by then. A story that merges later marks its own; the test of TASK-009 fails until then     |

Each module keeps its own test helpers (`test/support/events.ts`, `seats.ts`, `booking.ts`), so those are not shared.

## 8. Decisions

Approved by the owner in the chat on 2026-12-24:

- **Phase 1 stories may start before Phase 0 is finished**, as soon as what they need is on `main`. It takes 9 rounds instead of 16 and adds no new technology. This is an exception to "keep the phase order" in CLAUDE.md. `v0.1.0` is still tagged when Phase 0 is complete, but then contains the first endpoints of Phase 1.
- **The time limit for stalled transactions is a task of its own, TASK-021**, because holding seats is not safe without it. TASK-008 already needs it, so every later story has it.
- **A refused request leaves no order.** The customer gets `409`, and a flash sale does not fill the table with orders that never had a seat. The arrow from `pending` to `cancelled` in the mission stays for later phases.
- **One currency for the whole platform: VND**, which has no decimals. The API returns it with every price.
- **The test of TASK-033 lives in its own package, `tests/system`**, so Phase 5 does not have to move it. That is a fifth type of test in [TS-TEST-002](../coding-standards.md#ts-test-002-four-test-types), so TASK-033 writes an ADR, as ADR 0002 did for the repository checks.
- **Hold a seat (TASK-026) may go above 800 lines**, up to about 1,000. The lock, the order and the proof with 100 customers stay together, so `main` never has a hold that is not proven.
- **An event is sold by seat or by section, and the organizer chooses** (§2). An event sold by section shows only whether a section still has seats, never how many. The most seats per order is also set per event.
- **Selling by section is part of Phase 1** (TASK-035). The API picks the seats from the front row on.
- **Every event can have its own layout, in any shape** (§2, TASK-031). It is optional, and it can change while seats are being sold. A venue is only a text on the event.
- **From the start of an event on, every hold is refused**, also one that was sent just before it (§4). Decided on 2026-12-25.
- **In an event sold by section, each section is seated or standing**, and buyers never see how many places are left. An event is still sold in one way only. Decided on 2026-12-26; [ADR 0010](../adr/0010-standing-and-seated-sections.md) records how a standing place is stored.
- **Every table has an ID, and says who created and changed a row and when** (TASK-042). `created_by` and `updated_by` hold the ID of a user and are never empty. Decided on 2026-12-28; [ADR 0011](../adr/0011-id-and-audit-columns-in-every-table.md) records how they are filled.
- **Phase 1 leaves out** editing, deleting or withdrawing an event, reading your own drafts again, and orders for admins. Phase 3 adds the drafts, because the editor has to open them again. No phase of the roadmap has the others yet. The mission mentions only that organizers manage events and that admins monitor orders.
- **Organizers draw the layout in the web app, in Phase 3**, together with the screens to create an event, add its sections and publish it. The editor saves through the endpoint of TASK-031. Until then a layout is sent through the API.

**The mission, the roadmap and one sentence of Principle IX change with this design**, because fans no longer always pick exact seats, and organizers get screens of their own. [ADR 0008](../adr/0008-selling-by-seat-or-by-section.md) records it, in this pull request, because TASK-023, TASK-024 and TASK-025 already build on it. [ADR 0010](../adr/0010-standing-and-seated-sections.md) changes the mission, the roadmap and Principle IV, because a standing place has no number.

The limits in §2 and the ceiling of 10 seats per order are technical and can change in a spec.
