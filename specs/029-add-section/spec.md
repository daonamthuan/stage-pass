# Feature Specification: US-29 Add a section of seats with a price

**Task**: TASK-029, on the branch `feature/029`

**Created**: 2026-12-30

**Status**: Draft

**Phase design**: [Phase 1](../../docs/design/phase-1.md). This story takes from it the entities `sections` and `seats` with their rules and limits (§2), the first state of a seat (§3), and the rules for roles and for what is not yours (§5). Standing sections come from [ADR 0010](../../docs/adr/0010-standing-and-seated-sections.md).

**Input**: "Add a section of seats with a price: creates the seats row by row, or the places of a standing section; limits and unique names; no standing section in an event sold by seat" ([Phase 1 design, §7](../../docs/design/phase-1.md#7-stories)).

## Context

An organizer can create an event (TASK-025) and publish it (TASK-027), but it has nothing to sell. Until now it takes SQL to add seats. This story lets the organizer add one section at a time. They give its name, the price of every seat in it, and one of two things:

- for a **seated** section, the number of seats in each row, the front row first. The platform creates the seats A1, A2 and so on;
- for a **standing** section, the number of places. Nobody there has a number.

The number of rows in the database is the only record of how many places a section has. So a section is created with exactly its seats, or not at all.

A section cannot be changed or removed in Phase 1. An organizer who made a mistake in a draft leaves it unpublished and creates a new event.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Add a section

As an organizer, I want to add a section with its seats and their price to my event, so that customers have something to buy.

**Independent Test**: As an organizer, create an event sold by seat and add a section with rows of 3 and 2 seats: the answer says 5 seats. Publish the event and ask for its seat map without an account: it shows A1 to A3, B1 and B2, all available, with the price. Add the section again: 409, and the seat map is the same.

**Acceptance Scenarios**:

"An error" below means an answer in the format of [feature 006](../006-error-format/spec.md) (its FR-001). "Nothing is created" means no section and no seat.

1. **AC-29.1** **Given** I have an event, **When** I add a seated section with a name, a price and the number of seats in each of its rows, which can differ, **Then** I receive status 201 with exactly its ID, its name, its price in VND, that it is seated, and how many seats it has. Exactly the seats that I asked for exist, all of them available: the front row is `A`, the next one `B` and so on, and each row counts from 1. If the event is published, everyone sees the section in its seat map from then on.
2. **AC-29.2** **Given** I have an event sold by section, **When** I add a standing section with a name, a price and a number of places, **Then** I receive the answer of AC-29.1, now for a standing section. Exactly that many places exist, all of them available and none with a row or a number. The same event can have seated sections too.
3. **AC-29.3** **Given** a valid section, **When** another organizer tries to add it to my event, a draft or published, **Then** they receive the same error as for an ID that no event has, with status 404 and code `NOT_FOUND`, in which only the correlation ID differs. A customer or an admin receives one with status 403 and code `FORBIDDEN`, and a caller without a valid access token one with status 401 and code `UNAUTHORIZED`. Nothing is created.
4. **AC-29.4** **Given** I have an event, **When** a detail is missing, unknown or outside the limits of FR-003 to FR-005, belongs to the other kind of section, or asks for a standing section in an event sold by seat, **Then** I receive an error with status 400 and code `VALIDATION_FAILED` that names the invalid fields and repeats none of their values, and nothing is created. A text in place of the event's ID gets the same code.
5. **AC-29.5** **Given** my event has a section, **When** I add another one with the same name, **Then** I receive an error with status 409 and code `SECTION_NAME_TAKEN`, and nothing is created. If 10 requests with one new name arrive at the same moment, exactly one creates the section, with exactly its seats, and 9 receive this error. Another event can use the same name.
6. **AC-29.6** **Given** my event is close to a limit, 200 sections, or 5,000 seats if it is sold by seat and 50,000 if it is sold by section, **When** I add a section that reaches the limit exactly, **Then** it is created. One that would go beyond it gets an error with status 409 and code `EVENT_LIMIT_REACHED` that names the limit, and nothing is created. This also holds for 10 requests at the same moment that fit one by one but not together.

### Edge Cases

- **The answer gets lost**: the organizer sends the request again and receives 409 `SECTION_NAME_TAKEN`. That means the section exists, with all its seats.
- **The event is published**: sections can still be added, at any time. The new seats can be sold at once.
- **The event has started**: a section can be added, but nobody can hold its seats.
- **Names that differ only in upper and lower case**, such as `VIP` and `vip`, are two names. So are two that look the same but are made of different characters, such as an accent that a device sends separately.
- **White space around a name** is removed before names are compared, so `VIP` is taken if `VIP` is.
- **The name is taken and the event is full**: the error says that the name is taken. Otherwise a repeated request for the last section would look as if it had failed.
- **The kind of section is missing or wrong**: only this field is named, because it decides which other fields are valid. In every other case, all invalid and unknown fields are named in one answer.
- **A section that is too large for FR-005** gets a 400, also when the event has no room for it either. The 409 of AC-29.6 is only for a section that is valid by itself.
- **An organizer has just lost the role**: as in [feature 027](../027-publish-event/spec.md), their old access token works until it expires, at most 15 minutes after it was issued.
- **Many large sections of one event at the same moment**: they are created one after the other. A request that has to wait too long gets status 500, and nothing of it is created. Sending it again is safe.
- **A body that is no JSON, or larger than 100 KB**: refused as in feature 006, whoever sends it.
- **The database cannot be reached, or fails half-way**: status 500 with code `INTERNAL_ERROR`, and nothing is created. If only its answer comes too late, the section may exist all the same; sending the request again then gets the 409 above.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: An organizer MUST be able to add a section to their own event, a draft or published. The verified access token decides who they are. For every other organizer the event MUST look as if it did not exist (AC-29.1, AC-29.3).
- **FR-002**: Every caller who is not an organizer MUST be refused before the details or the event are looked at. This includes admins (AC-29.3).
- **FR-003**: A name MUST be one line of plain text with at most 100 characters as sent. White space around it is removed, and something MUST be left (AC-29.4).
- **FR-004**: A price MUST be a whole number of VND from 1 to 100,000,000. It applies to every seat of the section (AC-29.1, AC-29.4).
- **FR-005**: A seated section MUST have 1 to 20 rows with 1 to 100 seats each, so at most 2,000 seats. A standing section MUST have 1 to 10,000 places. Every detail MUST be given; none has a default (AC-29.1, AC-29.2, AC-29.4).
- **FR-006**: A seat of a seated section MUST have a row and a number, a standing place neither. The number of seats that exist MUST be exactly the number that was asked for (AC-29.1, AC-29.2).
- **FR-007**: A standing section MUST be refused in an event sold by seat (AC-29.4).
- **FR-008**: A section and all its seats MUST be created together or not at all, and nobody may see a part of them (AC-29.1 to AC-29.6).
- **FR-009**: Two sections of one event MUST NOT have the same name, also when they are added at the same moment (AC-29.5).
- **FR-010**: An event MUST NOT have more than 200 sections, nor more than 5,000 seats if it is sold by seat or 50,000 if it is sold by section, also when sections are added at the same moment (AC-29.6).
- **FR-011**: The section and each of its seats MUST record the organizer as the one who created them (AC-42.2 of [feature 042](../042-audit-columns/spec.md)).

This story adds two error codes: `SECTION_NAME_TAKEN` and `EVENT_LIMIT_REACHED`.

### Key Entities

- **Section**: as in [feature 024](../024-see-seat-map/spec.md). This story creates it and sets the limits for its name, its price and its number of seats.
- **Seat**: as in feature 024. This story creates it as available, together with its section.

## Success Criteria _(mandatory)_

- **SC-001**: With the README, a developer who has the account of an organizer creates an event, adds a section, publishes the event and sees the seats in the public seat map, without SQL.
- **SC-002**: On a developer's machine, the largest section of each kind, 2,000 seats in 20 rows and 10,000 standing places, is created in less than 1 second, a quarter of the time that the database allows: the median of 10 runs for each. While that happens, the API never stops answering other requests for more than 0.5 seconds.
- **SC-003**: In the test suite, every refused request leaves 0 sections and 0 seats behind.

## Out of Scope

- Changing or removing a section, a price or a seat. No phase has this yet; the design of Phase 3 decides whether the sections of a draft can be changed (ADR 0008).
- Adding seats to a section that exists. It would make the number of standing places uncertain (ADR 0010).
- Listing the sections of your own draft: Phase 3, together with the screens for organizers.
- Where sections and seats are in the room: TASK-031. Holding seats in a section: TASK-035.
- Row labels or seat numbers of your own, gaps in a row, and prices for single seats. The roadmap has no story for them.
- Several sections in one request. Each is a request of its own.

## Assumptions

The design leaves these open, and this spec decides them:

- **At most 20 rows with 100 seats each in a seated section.** The owner decided this on 2027-01-02. A larger area is split into several sections, each with its own name: an event sold by seat needs at least three to reach its 5,000 seats.
- **At most 10,000 places in a standing section.** They have no rows, so the limit above does not apply to them. It is the largest size that stays far below the 4 seconds that the database allows; the plan has the measurements.
- **A price of at most 100,000,000 VND.** It stops a price with too many zeros, which could never be corrected. The database cannot store a price above 2,147,483,647 anyway, so without a limit such a request would end with a 500. With this one, the total of an order with 10 such seats fits too.
- **The price is sent as a plain number**, because the platform has only one currency. The answer has the currency, as everywhere.
- **The answer has the number of seats, not the seats.** An organizer checks with it that no row was forgotten. A list of 2,000 seats would say nothing new. Customers never see this number.
- **A limit of the event is a 409, not a 400**: the request is valid and would have been accepted earlier.
