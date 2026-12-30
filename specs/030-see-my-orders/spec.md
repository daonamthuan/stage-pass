# Feature Specification: US-30 See my orders

**Task**: TASK-030, on the branch `feature/030`

**Created**: 2026-12-30

**Status**: Draft

**Phase design**: [Phase 1](../../docs/design/phase-1.md). This story takes from it the entities `orders` and `order_seats` (§2), the states of an order (§3), and the rules for lists, for who may read an order and for what is not yours (§5). It corrects one sentence of §7: this story does need something from the module `seats` (see [plan.md](plan.md#where-the-seats-are)).

**Input**: "See my orders: the list, in pages, and one order" ([Phase 1 design, §7](../../docs/design/phase-1.md#7-stories)).

## Context

A customer can hold seats (TASK-026, TASK-028), but the answer to that request is the only time they see their order. If it gets lost, they hold seats without knowing it, and asking again only says that the seats are taken. This story lets them find their orders again, all of them or one by its ID.

It only reads. Cancelling an order comes with TASK-032.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - See my orders

As a customer, I want to see the orders that I made, so that I know which seats I have, also when the answer to my request got lost.

**Independent Test**: As a customer, hold a seat, and later another one. The list has both orders, the later one first, and each can be opened by its ID. Another customer sees neither of them.

**Acceptance Scenarios**:

"An error" below means an answer in the format of [feature 006](../006-error-format/spec.md) (its FR-001).

1. **AC-30.1** **Given** I made several orders, one of them cancelled and one for an event that has started, and other customers made some too, **When** I ask for my orders, **Then** I receive status 200 with exactly my orders, the newest first. Each has the same details as when I made it (AC-26.1, AC-28.1), with its status of now: a cancelled order still lists its seats, and every seat has the price at which it was held.
2. **AC-30.2** **Given** I have more orders than one page holds, some of them made at the same moment, **When** I ask for a page and then follow each answer to the next one until there is none, **Then** I receive every order exactly once and in order, also when I make another order in between. A page holds 20 orders, or as many as I ask for, from 1 to 100.
3. **AC-30.3** **Given** I am logged in, **When** I ask for the list with a page size outside these limits, with a text for the next page that cannot come from an answer, or with a parameter that the operation does not know, or for one order with a text that is no ID, **Then** I receive an error with status 400 and code `VALIDATION_FAILED` that names every wrong parameter and repeats none of their values.
4. **AC-30.4** **Given** an order that I made, **When** I ask for it by its ID, **Then** I receive status 200 with the same details as in the list. **Given** an order of someone else, or an ID that no order has, **Then** I receive the same error in both cases, with status 404 and code `NOT_FOUND`, in which only the correlation ID differs. This also holds if I am an admin, or the organizer of the event.
5. **AC-30.5** **Given** I made an order as a customer and am an organizer or an admin now, **When** I ask for the list or for this order, **Then** I receive it as before. Without a valid access token, I receive an error with status 401 and code `UNAUTHORIZED` from both, whatever else is in the request.

### Edge Cases

- **I have no orders**: status 200 with an empty list, and no next page. An organizer who never made an order gets the same.
- **I make an order while I go through the pages**: it is the newest, so it is missing from the pages after that. I see it when I start again.
- **An order is cancelled while I go through the pages**: it stays at its place in the list, because that depends only on when it was made.
- **I held a seat, cancelled, and held it again**: the seat is in both orders, once in each.
- **An order has places in a standing section**: they come without a row and a number, as in feature 026. No such order can be made before TASK-035.
- **Someone uses the text for the next page from the list of another customer, or of the events**: they still see only their own orders. The text only says where a page starts.
- **The ID of the order is in upper case**: it is the same ID.
- **The database cannot be reached**: status 500 with code `INTERNAL_ERROR`.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: Everyone who is logged in MUST be able to list the orders that they made and to see one of them, whatever their role is now (AC-30.1, AC-30.4, AC-30.5).
- **FR-002**: Whose orders are shown MUST depend only on the account that the verified access token names. No answer may hold an order of someone else, or tell that it exists (AC-30.1, AC-30.4).
- **FR-003**: An order MUST look the same in the list, by its ID and in the answer to the request that made it, except for its status. Its seats come in the order of the seat map, as AC-28.1 describes (AC-30.1, AC-30.4).
- **FR-004**: The price of a seat MUST be the one that the order keeps, not the one of the section (AC-30.1).
- **FR-005**: The list MUST hold orders of every status and of every event, whether it has started or not (AC-30.1).
- **FR-006**: The list MUST be ordered by the time at which the orders were made, the newest first, and by ID between orders of the same moment (AC-30.1, AC-30.2).
- **FR-007**: The list MUST come in pages of 20 orders by default and 100 at most, and each answer MUST say how to get the next page, or that there is none. Going through all pages MUST NOT repeat or skip an order (AC-30.2).
- **FR-008**: Every parameter MUST be checked before the database is asked for an order, and after the access token (AC-30.3, AC-30.5).

This story adds no error code and changes no data.

### Key Entities

- **Order**: as in [feature 028](../028-hold-several-seats/spec.md), with 1 to 10 seats and the status `held` or `cancelled`. It belongs to the account that made it, for good.

## Success Criteria _(mandatory)_

- **SC-001**: Going through the pages of a list with several orders of the same moment, with every page size from 1 to the number of orders, returns each order exactly once and in order.
- **SC-002**: 0 answers in the test suite hold an order of someone else.
- **SC-003**: For a customer with 10,000 orders of 10 seats each, every page of 100 arrives in less than 200 milliseconds on a developer's machine, the last page like the first.

## Out of Scope

- Cancelling an order: TASK-032.
- Orders for admins, or for the organizer of an event: no phase has this yet (Phase 1 design, §8).
- Filtering the list, for example by event or status, and the total number of orders: no story asks for it.
- The end of a hold: Phase 2.
- The page that shows the orders: Phase 3.

## Assumptions

The design leaves these open, and this spec decides them:

- **The list shows whole orders, with their seats**, not a short form. An order has at most 10 seats, and someone who lost an answer looks for exactly these.
- **An order names its event only by its ID**, as feature 026 decided. A client that wants to show the name asks for the event, once for each event on the page.
- **A cancelled order keeps its seats in the answer.** The contract of feature 026 requires at least one seat in every order. TASK-032 has to leave them there.
- **The text for the next page is not secret and not bound to one account**, as in feature 023.
