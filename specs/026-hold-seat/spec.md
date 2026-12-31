# Feature Specification: US-26 Hold a seat

**Task**: TASK-026, on the branch `feature/026`

**Created**: 2026-12-27

**Status**: Draft

**Phase design**: [Phase 1](../../docs/design/phase-1.md). This story takes from it the entities `orders` and `order_seats` (§2), the first change of a seat and of an order (§3), the lock and the rules for its transaction (§4), the rules for `POST /orders` (§5), and the numbers for 100 requests at once (§6).

**Input**: "Hold a seat: an order with one seat, the lock, the proof with 100 customers; refuses an event sold by section" ([Phase 1 design, §7](../../docs/design/phase-1.md#7-stories)).

## Context

A visitor can see which seats of an event are free (TASK-024). This story lets a customer take one, so that nobody else can. It is the core promise of StagePass: when many people want the same seat at the same moment, exactly one gets it.

Whoever gets the seat has an **order** that holds it. Everyone else is told at once that the seat is taken, and nothing is stored for them.

This is the smallest version that is safe. It holds exactly one seat, and the hold does not end by itself. The stories after it add several seats at once (TASK-028), the list of your orders (TASK-030) and cancelling (TASK-032). Nobody can add seats through the API yet (TASK-029), so trying this story by hand needs rows that are put into the database with SQL.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Hold a seat

As a customer, I want to hold a seat that I picked on the seat map, so that nobody else can take it.

**Independent Test**: As a customer, hold seat A1 of a published event sold by seat: the answer is an order with this seat and its price, and the seat map shows A1 as held. Let 100 customers ask for seat A2 at the same moment: one gets an order, and 99 are told that the seat is taken.

**Acceptance Scenarios**:

"An error" below means an answer in the format of [feature 006](../006-error-format/spec.md) (its FR-001).

1. **AC-26.1** **Given** a published event sold by seat in which seat A1 is free, **When** I, a customer, ask to hold A1, also while someone else is taking the seat next to it, **Then** I receive status 201 with an order that has exactly its ID, the ID of the event, the status `held`, the time it was made in UTC, and one seat: its ID, the name of its section, its row, its number and its price in VND. The order is stored with this price and belongs to the account that my access token names. The same account is stored as the one who created the order and its seat, and as the one who changed seat A1 last. The seat map then shows A1 as held.
2. **AC-26.2** **Given** seat A1 is free, **When** 100 customers ask to hold it at the same moment, **Then** exactly one receives status 201, the other 99 receive an error with status 409 and code `SEAT_UNAVAILABLE`, and exactly one order is stored.
3. **AC-26.3** **Given** an order holds seat A1, **When** any customer asks to hold it, also the one whose order it is, **Then** they receive the error of AC-26.2, no order is stored, and the first order stays as it is. Should this check ever fail, the database itself refuses to store a second order with this seat for as long as the first one has it.
4. **AC-26.4** **Given** an ID that no event has, a draft, or a seat that is not in the event I name, because it belongs to another event or does not exist, **When** I ask to hold the seat, **Then** I receive the same error in all these cases, with status 404 and code `NOT_FOUND`. No order is stored, and no seat changes.
5. **AC-26.5** **Given** I am logged in as an organizer or an admin, **When** I ask to hold a seat, with a valid request or not, **Then** I receive an error with status 403 and code `FORBIDDEN`. Without a valid access token I receive one with status 401 and code `UNAUTHORIZED`. No order is stored, and no seat changes.
6. **AC-26.6** **Given** I am a customer, **When** the event or the seats are missing or are no valid IDs, I name no seat or more than one (_more than one: superseded by AC-28.4_), the request has a field that the operation does not know, or the event is sold by section, **Then** I receive an error with status 400 and code `VALIDATION_FAILED` that names every invalid field and repeats none of their values. No order is stored, and no seat changes.

### Edge Cases

- **The answer gets lost**: the order exists, but the customer does not know it. Asking again gets a 409 for their own seat. With TASK-030 they find the order in their list. Phase 2 adds a key that makes repeating safe.
- **The check whether the seat is free is ever wrong**: the database refuses the second order. That customer gets status 500 with code `INTERNAL_ERROR`, nothing is stored for them, and the log has the error, because it is a mistake in the code that somebody has to find.
- **The API or the database stops while a seat is being held**: either the order and the hold are both stored, or neither is.
- **Two customers want two different seats of the same section**: neither waits for the other.
- **A visitor loads the seat map while a seat is being held**: they do not wait. They see the seat as free until the order is stored, and as held after that.
- **More requests at once than the API can work through**: whoever waits longer than 2 seconds for a turn gets status 503 with code `SERVICE_UNAVAILABLE` (AC-46.1 of [feature 046](../046-answer-overload/spec.md); a 500 until then). No seat is held for them, and they can ask again.
- **The event has started already**: superseded by AC-28.5, which refuses the hold.
- **The same customer asks for one seat after the other**: each request makes an order of its own. The most seats that an organizer sets counts for one order, not for one customer.
- **Someone has just become an organizer or an admin**: their old access token can still hold seats until it expires, at most 15 minutes after it was issued (AC-10.3). The order stays theirs.
- **The ID of the event or the seat is in upper case**: it is the same ID.
- **A body that is no JSON, or larger than 100 KB**: refused as in feature 006, whoever sends it.
- **The database cannot be reached**: status 500 with code `INTERNAL_ERROR`, and no seat is held.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: Customers MUST be able to hold one free seat of a published event that is sold by seat. This creates an order with the status `held` (AC-26.1).
- **FR-002**: A seat MUST NOT be in more than one order that has not given it back, however many requests arrive at once (AC-26.2, AC-26.3).
- **FR-003**: The database itself MUST refuse a second such order, independent of the code that checks it (AC-26.3).
- **FR-004**: The order, its seat and the state of the seat MUST be stored together or not at all. A refused request MUST NOT store or change anything (AC-26.1 to AC-26.6).
- **FR-005**: The order MUST belong to the account that the verified access token names, and nothing else in the request may choose another one. Every row that a hold writes MUST name this account in its audit columns, as [feature 042](../042-audit-columns/spec.md) requires (AC-26.1, AC-26.6).
- **FR-006**: The order MUST keep the price that the seat had when it was held (AC-26.1).
- **FR-007**: Everyone who is not a customer MUST be refused before any detail of the request is looked at (AC-26.5).
- **FR-008**: A draft, and a seat of another event, MUST look like something that does not exist (AC-26.4).
- **FR-009**: The request MUST take a list of seats from the start, and this story MUST refuse every list that does not have exactly one (_superseded by FR-001 of feature 028, which allows several_). An event sold by section MUST be refused, whatever seat is named (AC-26.6).
- **FR-010**: A client MUST be able to rely on this from the start: a seat in an order can come without a row and a number. No such seat can be held before TASK-035 (AC-26.1).
- **FR-011**: A request MUST NOT wait for a request that wants another seat, except for its turn at the database (AC-26.1).

This story adds the error code `SEAT_UNAVAILABLE` (409): the seat is taken, and nothing was held.

### Key Entities

- **Order**: what one customer holds of one event. It has a status, the time it was made, and its seats. In this story it always has exactly one seat, and its status is always `held`. The status `cancelled` is known already, and TASK-032 is the first to use it.
- **Seat of an order**: which seat the order has and at what price. It also knows whether the order has given the seat back, which nothing does before TASK-032.
- **Seat**: as in [feature 024](../024-see-seat-map/spec.md). This story is the first to change its state, from available to held.

## Success Criteria _(mandatory)_

- **SC-001**: In the test suite, 100 customers ask for one seat at the same moment, and it ends up in exactly 1 order. The other 99 all learn that it is taken, and nobody gets another error.
- **SC-002**: On a developer's machine, the last of these 100 answers arrives less than 1 second after the first request was sent, half of the 2 seconds that a request may wait for its turn.
- **SC-003**: Refused requests leave 0 orders and 0 held seats behind.

## Out of Scope

- Several seats in one order, refusing a hold once the event has started, and the log line for each change of an order: TASK-028.
- Seeing your orders: TASK-030. Cancelling one and freeing its seat: TASK-032.
- Holding seats in an event sold by section: TASK-035.
- The end of a hold after 10 minutes, with its countdown, and safe repeats with an `Idempotency-Key`: Phase 2.
- Limiting how often someone may ask: Phase 2. Limiting how many seats one customer may hold in several orders: no phase has this yet.
- Paying: Phase 6.
- The same proof from the outside, through public endpoints only: TASK-033.

## Assumptions

The design leaves these open, and this spec decides them:

- **The order names each seat by its section, row and number**, so a customer can read what they hold without loading the seat map. It names the event only by its ID, because `GET /events/{eventId}` shows the rest, also after the start.
- **The order shows when it was made**, because the list of TASK-030 is sorted by it. This is the only audit column in the answer. [ADR 0011](../../docs/adr/0011-id-and-audit-columns-in-every-table.md) allows one only where a spec asks for it, as this one does.
- **The order has no total.** With one seat, the price of the seat is the total. TASK-028 decides whether to add one.
- **The answer gives no end time for the hold**, because holds do not end yet (design, §3).
- **The error does not say who has the seat**, not even to the customer whose own order holds it.
- **One customer may hold many seats, one order after the other.** Together with holds that do not end, one person could block a whole event. That is acceptable only because nothing is deployed before Phase 8. Phase 2 brings the end of a hold and the rate limits.
