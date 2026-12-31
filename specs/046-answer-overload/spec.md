# Feature Specification: US-46 Tell clients to try again when StagePass is overloaded

**Task**: TASK-046, on the branch `feature/046`

**Created**: 2026-12-31

**Status**: Draft

**Phase design**: [Phase 1](../../docs/design/phase-1.md). This story takes from it the limits on connections (§6) and the rules for errors (§5), and adds one code to them.

**Input**: "When a request gets no database connection within 2 seconds, answer 503 `SERVICE_UNAVAILABLE` with `Retry-After` instead of 500 `INTERNAL_ERROR`", asked for by the owner after the test of AC-26.2 failed once on a busy machine.

## Context

The API works on 10 requests with the database at a time. Every other request waits for its turn, for at most 2 seconds. Whoever waits longer gets status 500 with code `INTERNAL_ERROR`, as [feature 026](../026-hold-seat/spec.md) decided.

That answer is wrong in two ways. It tells the customer that something is broken, although trying again a moment later works. And in the log, a busy minute looks the same as a mistake in the code.

This story gives the case an answer of its own. It does not make the API faster, and nobody waits longer than before.

## Clarifications

### Session 2026-12-31

- Q: Which error does the API answer when the database refuses the connection at once, for example because it is not running? → A: It stays the 500 of the older specs.
- Q: Is the value of `Retry-After` fixed, or different each time so that clients come back spread out? → A: Fixed at 2 seconds. Spreading the clients out is up to them.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Tell an overloaded API from a broken one

As a customer in a rush for seats, I want to be told to try again when StagePass is too busy, so that I don't take it for broken and give up.

**Independent Test**: Keep all connections of the API busy and ask for the list of events: after 2 seconds, the answer is 503 `SERVICE_UNAVAILABLE` with a `Retry-After` header. Free the connections and ask again: 200.

**Acceptance Scenarios**:

"An error" below means an answer in the format of [feature 006](../006-error-format/spec.md) (its FR-001). "Its turn" means a connection to the database.

1. **AC-46.1** **Given** a request that needs the database, **When** it does not get its turn within 2 seconds, **Then** it receives an error with status 503 and code `SERVICE_UNAVAILABLE`, without a `detail`, and the header `Retry-After` with the value `2`. This holds for reading and for changing something, and with or without an access token.
2. **AC-46.2** **Given** I tried to hold a seat and received the error of AC-46.1, **When** the API has free connections again and I send the same request once more, **Then** I receive the order with status 201, and it is the only one stored for me.
3. **AC-46.3** **Given** 100 customers ask for the same free seat at the same moment, and most of them do not get their turn in time, **Then** exactly one receives status 201, everyone else receives either the 409 `SEAT_UNAVAILABLE` of AC-26.2 or the error of AC-46.1, nobody receives a 500, and exactly one order is stored.
4. **AC-46.4** **Given** a request that is answered as in AC-46.1, **Then** its cause is logged exactly once, as a warning with the correlation ID of the request, and no line of the request is an error.
5. **AC-46.5** **Given** a request that fails with the database in another way, because it got its turn and then took too long, or because the database refuses the connection at once, **When** a client calls it, **Then** it still receives status 500 with code `INTERNAL_ERROR` and no `Retry-After`, and the cause is logged as an error, as in AC-06.5.

### Edge Cases

- **The database hangs and does not even accept a new connection**: the request got no turn either, so it receives the 503. The API cannot always tell this from a rush. A request that hangs during its turn still receives the 500.
- **The request had its turn before, and waits for a second one**: it receives the 503 as well. No operation changes something and then asks for another turn, so nothing was changed.
- **The readiness check**: it has its own 503 with its own body (AC-01.7), which does not change. While all connections are busy, it says that the API is not ready.
- **A request that needs no database**, such as one with an invalid body or without a valid access token: it is answered as before, however busy the API is.
- **All clients try again after exactly 2 seconds**: they come back as a crowd, and some may be told to wait again. Clients should add a little random time. The waiting room of Phase 2 is the real answer to a crowd.
- **`LOG_LEVEL=error` or `fatal`**: the warning is not written, which is what an operator who sets this level asks for.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: The system MUST answer every request that did not get its turn in time with status 503 and code `SERVICE_UNAVAILABLE`, whichever operation it calls (AC-46.1, AC-46.3).
- **FR-002**: That answer MUST tell the client in `Retry-After` to wait 2 seconds, the same for everyone, and MUST NOT say anything about the cause (AC-46.1).
- **FR-003**: The system MUST NOT have changed anything for a request that it answers this way, so that sending it again is safe (AC-46.2, AC-46.3).
- **FR-004**: The system MUST log the cause as a warning, so that an operator can tell a busy API from a failing one (AC-46.4).
- **FR-005**: Every other unexpected failure MUST stay a 500. In particular, a request that fails during its turn MUST NOT be answered with the 503, because it may have changed something (AC-46.5).
- **FR-006**: The time a request waits for its turn MUST stay at 2 seconds (AC-46.1).

## Success Criteria _(mandatory)_

- **SC-001**: In the test suite, 100 customers who overload the API with requests for one seat receive 0 answers with status 500, and the seat ends up in exactly 1 order.
- **SC-002**: From the log alone, an operator can count how many requests were turned away because they did not get their turn in time, without counting any other failure.

## Out of Scope

- More connections, a longer wait, or a queue: the locking variants and the waiting room of Phase 2.
- Limiting how often someone may ask: Phase 2, together with Redis.
- A 503 when the database refuses the connection at once, for example because it is not running. The features so far promise a 500 for it (for example the edge cases of features 007 and 026), and trying again after 2 seconds would rarely help.
- Keeping the tests of the 100 customers (AC-26.2, AC-28.3) from failing on a busy machine: they expect only 201 and 409, so a 503 makes them fail just as the 500 did. That is a chore.
- Trying again by itself, and what the web app shows: Phase 3.

## Assumptions

- **`Retry-After` is 2 seconds whatever the wait for a turn is.** Both are 2 today, but they answer different questions, so changing one does not change the other. The API does not know when it will be less busy, and an exact number would promise more than it can keep.
- **AC-26.2 and AC-28.3 stay as they are.** They describe an API that answers in time, as measured there. This story says what happens when it does not.

## What this changes in older specs

Feature 026 has the edge case "More requests at once than the API can work through", with status 500. It now points here. In the other specs, "the database cannot be reached" keeps its 500 when the connection is refused, and becomes the 503 of this story when a new connection gets no reaction within 2 seconds.
