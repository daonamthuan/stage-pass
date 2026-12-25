# Feature Specification: US-24 See the seat map of an event

**Task**: TASK-024, on the branch `feature/024`

**Created**: 2026-12-26

**Status**: Draft

**Phase design**: [Phase 1](../../docs/design/phase-1.md). This story takes from it the entities `sections` and `seats` (§2), the states of a seat (§3), the rules for the seat map and for what does not exist (§5), and the boundaries between modules (§1, [ADR 0009](../../docs/adr/0009-module-boundaries.md)). It changes the design in one point: a section is seated or standing ([ADR 0010](../../docs/adr/0010-standing-and-seated-sections.md)).

**Input**: "See the seat map of an event: sections with their price, seated or standing, and whether seats are left; the seats too, if they are sold by seat. Its service can also give those of a draft to another module" ([Phase 1 design, §7](../../docs/design/phase-1.md#7-stories)). On 2026-12-26 the owner added that an event sold by section can have standing and seated sections, and that buyers never see how many places are left.

## Context

A visitor who found an event (TASK-023) wants to know what a ticket costs and what is still free. An event is sold in one of two ways, and the organizer chooses which:

- **By seat**: the visitor sees every seat and picks exact ones.
- **By section** (a zone), for large events: the visitor picks a section. Each section is **seated**, and the platform later assigns numbered seats, or **standing**, and nobody has a number. The visitor sees only whether something is free, never how much.

Nobody can add a section yet: that comes with TASK-029. Until then, trying this story by hand needs rows that are put into the database with SQL. Reading comes first on purpose, so that holding a seat (TASK-026) does not have to wait for the organizer's stories.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - See the seat map of an event

As a visitor, I want to see the sections of an event with their prices and what is still free, so that I can decide where to sit or stand before I buy.

**Independent Test**: Take an event sold by seat with one held seat, and an event sold by section with a seated and a standing section. Without logging in, ask for the seat map of both: the first shows every seat and which one is held, the second shows only the two sections, their prices and whether something is free.

**Acceptance Scenarios**:

"An error" below means an answer in the format of [feature 006](../006-error-format/spec.md) (its FR-001). "Free" means that no order has the seat or the standing place.

1. **AC-24.1** **Given** a published event sold by seat, with sections of different prices and rows of different lengths, **When** a visitor without an account asks for its seat map, **Then** they receive status 200 with every section, ordered by name. Each has exactly its ID, its name, its price in VND, that it is seated, whether at least one seat is free, and all its seats, the front row first. Each seat has exactly its ID, row, number, and whether it is available or held.
2. **AC-24.2** **Given** an event sold by seat in which orders hold some seats of one section and all seats of another, **When** a visitor asks for its seat map, **Then** exactly those seats are held, the first section still has something free and the second does not.
3. **AC-24.3** **Given** a published event sold by section, with a seated and a standing section, **When** a visitor asks for its seat map, **Then** each section has exactly its ID, its name, its price in VND, whether it is seated or standing, and whether something is free. No seat is listed, and nothing tells how many there are, are free or are taken.
4. **AC-24.4** **Given** a seated and a standing section of an event sold by section, each with one free place left, **When** that place is taken and later given back, **Then** the seat map shows each section as available, then as not available, then as available again.
5. **AC-24.5** **Given** a draft with sections, or an ID that no event has, **When** anyone asks for its seat map, **Then** both receive the same error with status 404 and code `NOT_FOUND`, in which only the correlation ID differs. A text that is no ID gets status 400 and code `VALIDATION_FAILED`.
6. **AC-24.6** **Given** a draft with sections, **When** another part of the system that already knows the draft asks for them, **Then** it receives the same details as the seat map of a published event: with all seats if the event is sold by seat, and without any if it is sold by section.

### Edge Cases

- **The event has no sections yet**: status 200 with an empty list. An event may be published before its sections are added.
- **The event has started**: the same answer as before. Only holding a seat is refused then (TASK-026).
- **A seat is taken while the answer is on its way**: the visitor sees it as free. Only holding it decides who gets it.
- **A section is added while a visitor looks at the map**: it appears when they ask again.
- **A section without any seat**: not available. The API will never create one (design, §2).
- **More than 26 rows**: row `AA` comes after row `Z`, not after row `A`.
- **A logged-in caller** receives the same answers as a visitor. An organizer also gets a 404 for their own draft; Phase 3 brings a way to open drafts again.
- **A section name with accents, or with text that looks like HTML**, comes back as it was stored. The client has to show it as text.
- **The database cannot be reached**: status 500 with code `INTERNAL_ERROR`.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: Everyone MUST be able to see the sections of a published event without an account, with the price, whether the section is seated or standing, and whether something is free (AC-24.1, AC-24.3).
- **FR-002**: In an event sold by seat, the answer MUST list every seat of every section, the front row first and by number within a row, and MUST say for each whether it is available or held (AC-24.1, AC-24.2).
- **FR-003**: In an event sold by section, no answer may list a seat or tell how many there are, are free or are taken (AC-24.3).
- **FR-004**: Whether something is free MUST follow the state of the seats: a section is available as long as at least one of its seats is (AC-24.2, AC-24.4).
- **FR-005**: No answer may tell who holds a seat (AC-24.1).
- **FR-006**: A draft MUST look like an event that does not exist (AC-24.5).
- **FR-007**: The ID MUST be checked before the database is asked (AC-24.5).
- **FR-008**: A standing place MUST be kept like a seat, with the same states, but without a row and a number. The system MUST refuse to store two seats with the same row and number in one section, and two sections with the same name in one event (AC-24.1, AC-24.3).
- **FR-009**: Only the part of the system that owns sections and seats may read or write them. It MUST be able to give the sections of a draft to another part, which is responsible for who may see them (AC-24.6).

This story adds no error code.

### Key Entities

- **Section**: a part of an event in which every seat has the same price. It has a name, is unique by that name in its event, and is seated or standing. Only an event sold by section has standing ones.
- **Seat**: one place that can be sold once. It belongs to one section and is available or held. In a seated section it has a row and a number, in a standing section neither.

## Success Criteria _(mandatory)_

- **SC-001**: The answer for an event sold by section does not grow with the number of places. Finding out what is free in sections of 25,000 places reads at most 10 database pages for each section, once the database has done its routine clean-up after the sales. Before that, it reads at most 150 pages for each section, after a first answer that takes less than 100 ms.
- **SC-002**: The answer for an event sold by seat with 5,000 seats in 200 sections, the most the design allows, is at most 0.6 MB.
- **SC-003**: 0 answers in the test suite hold a draft, or a seat of an event sold by section.

## Out of Scope

- Adding sections and seats, the limits on their number, and refusing a price below 1, a seat with only some of row, row position and number, and a standing section in an event sold by seat: TASK-029.
- Holding seats: TASK-026 for events sold by seat, TASK-035 for events sold by section.
- Where the sections and seats are in the room: the layout, TASK-031.
- Live updates, and the page that shows the map: Phase 3.
- Caching the seat map, and limiting how often someone may ask: Phase 2, together with Redis.
- The state of a paid seat: Phase 6.

## Assumptions

- **"Zone" is called "section" in the API and in the code**, as in the design. Both mean the same.
- **A standing ticket has no number at all**, not even an internal one that is only hidden. A number would tell buyers how many tickets were sold before theirs.
- **The most seats per order counts standing places too.** The organizer sets one limit for the whole event.
- **Sections are ordered by name**, because nothing else puts them in an order yet. A client can sort them by price.
- **A held seat is shown as held, not only as taken.** It can become free again, and Phase 6 adds a state for a seat that is sold for good.
