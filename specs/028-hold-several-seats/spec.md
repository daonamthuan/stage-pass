# Feature Specification: US-28 Hold several seats at once, or none

**Task**: TASK-028, on the branch `feature/028`

**Created**: 2026-12-30

**Status**: Draft

**Phase design**: [Phase 1](../../docs/design/phase-1.md). This story takes from it the rules for the transaction and its lock order (§4), the refusal from the start of an event on (§4, §8), the rules for `POST /orders` and the code `EVENT_ALREADY_STARTED` (§5), and the log line for each change of an order (§5).

**Input**: "Hold several seats at once, or none: as many as the event allows, no deadlock, refused once the event has started, the log line per change" ([Phase 1 design, §7](../../docs/design/phase-1.md#7-stories)).

## Context

A customer can hold one seat per order (TASK-026). People go to events together, so this story lets one order hold several seats. A family that wants four seats has no use for three of them, so the order gets all of its seats or none.

Several seats bring a new danger: two customers who want the same seats in a different order could block each other. This story makes sure that they queue instead.

It also closes two gaps that TASK-026 left open on purpose: seats of an event that has started are no longer sold, and the log says when an order changes.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Hold several seats at once, or none

As a customer, I want to hold all the seats of my group in one order, so that we either sit where we chose or choose again.

**Independent Test**: As a customer, hold the seats A1 and A2 of an event: one order has both. Ask for A2 and A3: refused, and the seat map still shows A3 as available.

**Acceptance Scenarios**:

"An error" below means an answer in the format of [feature 006](../006-error-format/spec.md) (its FR-001).

1. **AC-28.1** **Given** a published event sold by seat that allows 4 seats per order, **When** I, a customer, ask to hold 4 free seats of it, also from different sections, **Then** I receive status 201 with one order that has exactly these seats, each with the price of its own section, in the order of the seat map: by the name of the section, then from the front row on, then by number. The seat map shows all of them as held. The order, its seats and the held seats name me as the one who wrote them, as in AC-26.1.
2. **AC-28.2** **Given** one of the seats I ask for is taken, **When** I ask to hold them, **Then** I receive the error of AC-26.2, with status 409 and code `SEAT_UNAVAILABLE`, which does not say which seat it was. **Given** one of them does not exist in this event, **Then** I receive the error of AC-26.4, with status 404 and code `NOT_FOUND`, also if another one is taken. In both cases no order is stored, and the other seats stay available.
3. **AC-28.3** **Given** 100 customers whose choices overlap, each with several of the same 10 free seats and named in any order, **When** they ask at the same moment, **Then** each of them receives either status 201 with all their seats or the 409 of AC-28.2, and nobody receives another error. No seat is in two orders, and every held seat is in an order.
4. **AC-28.4** **Given** I am a customer, **When** I name no seat, more seats than the event allows, more than 10, or one seat twice, also once in upper and once in lower case, **Then** I receive an error with status 400 and code `VALIDATION_FAILED` that names the field `seatIds`, says what is wrong and repeats none of the IDs. For too many seats, it says how many are allowed: the limit of the event, or 10 if I name more than 10. No order is stored, and no seat changes.
5. **AC-28.5** **Given** a published event that has started, **When** I ask to hold seats of it, free or not, **Then** I receive an error with status 409 and code `EVENT_ALREADY_STARTED`. The same holds if I asked before the start and the event started while my request was waiting for a seat. No order is stored, and no seat changes.
6. **AC-28.6** **Given** a hold that succeeded, **When** someone looks at the log, **Then** it has exactly one line for this change of the order, with the ID of the order, its old state `pending`, its new state `held` and the correlation ID of the request. A refused request has no such line.

### Edge Cases

- **An event allows one seat per order**: a request for two is refused as too many (AC-28.4). One seat works as before.
- **Too many seats of an event that has started**: 400. The request is checked before the clock.
- **The event starts between the last check and the moment at which the order is stored**: the hold counts. Nothing but the end of the transaction lies between the two.
- **The clock of the API is wrong**: it does not matter. Only the clock of the database decides, the same for every instance of the API.
- **A customer wants more seats than one order may have**: they can make a second order, as TASK-026 decided. The limit counts for one order.
- **The answer gets lost**: the order exists. Asking again gets a 409 for their own seats, and TASK-030 lets them find the order.
- **The API stops after the order is stored and before the log line is written**: the order stands, and its line is missing. The stored order has its customer and its time.
- **The log level is set above `info`**: the line is not written. It helps an operator to follow an order; it is no record of its own.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: One order MUST be able to hold from 1 seat up to as many as its event allows, of one event sold by seat (AC-28.1, AC-28.4).
- **FR-002**: A request MUST get all of its seats or none. A refused request MUST NOT store or change anything (AC-28.2 to AC-28.5).
- **FR-003**: Requests for the same seats in a different order MUST NOT block each other (AC-28.3).
- **FR-004**: A seat MUST NOT be in more than one order that has not given it back, also when requests overlap only in part (AC-28.3).
- **FR-005**: A seat that is named twice MUST be refused, not counted once (AC-28.4).
- **FR-006**: From the start of an event on, every hold MUST be refused, also one that was sent in time but had to wait. The clock of the database decides (AC-28.5).
- **FR-007**: Every order MUST keep the price that each of its seats had when it was held (AC-28.1).
- **FR-008**: The system MUST write one structured log line for each change of an order, after the change is stored (AC-28.6).
- **FR-009**: This story adds one error code (AC-28.5):

  | Code                    | Status | Meaning                                               |
  | ----------------------- | ------ | ----------------------------------------------------- |
  | `EVENT_ALREADY_STARTED` | 409    | The event has begun, and its seats are no longer sold |

Everything that [feature 026](../026-hold-seat/spec.md) requires stays as it is, except for the places below.

### What this replaces

- **AC-26.6 and FR-009**: more than one seat is no longer refused. AC-28.4 and FR-001 take their place; the rest of both stays.
- **The edge case "the event has started already"** of feature 026, where the hold still worked: AC-28.5.

All of them are marked in the spec of feature 026.

### Key Entities

- **Order**: as in feature 026, now with 1 to 10 seats. `pending` is the state of an order while its request runs. It is only in the log line, never stored and never in an answer.

## Success Criteria _(mandatory)_

- **SC-001**: In the test suite, 100 customers with overlapping choices leave 0 seats in two orders, 0 orders with only a part of their seats, and 0 answers other than 201 and 409.
- **SC-002**: On a developer's machine, the last of these 100 answers arrives less than 1 second after the first request was sent, as for one seat (SC-002 of feature 026).
- **SC-003**: Refused requests leave 0 orders and 0 held seats behind.

## Out of Scope

- Holding seats in an event sold by section: TASK-035.
- Seeing your orders: TASK-030. Cancelling one, and its log line: TASK-032.
- Adding a seat to an order or giving back one of several: no phase has this. An order is cancelled as a whole.
- Offering other seats when one is taken: no phase has this.
- The end of a hold after 10 minutes, `Idempotency-Key` and rate limits: Phase 2.

## Assumptions

The design and feature 026 leave these open, and this spec decides them:

- **The order has no total.** Feature 026 left this to TASK-028. A client adds up at most 10 whole numbers in one currency. What is charged is decided with the payment, in Phase 6.
- **The answer lists the seats in the order of the seat map**, not as they were sent, so an order looks the same whenever it is read. TASK-030 does the same.
- **A seat that is named twice is an error**, because it is most likely a mistake in the client. Counting it once would give the customer fewer seats than they asked for.
- **A missing seat goes before a taken one** (AC-28.2): a request with an ID that is wrong can never succeed.
