# Feature Specification: US-23 Browse upcoming events

**Task**: TASK-023, on the branch `feature/023`

**Created**: 2026-12-25

**Status**: Draft

**Phase design**: [Phase 1](../../docs/design/phase-1.md). This story takes from it the entity `events` (§2), the states of an event (§3), the rules for lists and for what does not exist (§5), and the boundaries between modules (§1), which it records in [ADR 0009](../../docs/adr/0009-module-boundaries.md).

**Input**: "Browse upcoming events: the list, in pages, and one event. Drafts are hidden, past events are not in the list" ([Phase 1 design, §7](../../docs/design/phase-1.md#7-stories)).

## Context

This is the first story of Phase 1. Before anyone can hold a seat, they have to find an event. It is open to everyone, because nobody should need an account to look around.

Nobody can create an event yet: that comes with TASK-025 and TASK-027. Until then, trying this story by hand needs events that are put into the database with SQL. Reading comes first on purpose, so that the seat map (TASK-024) and holding a seat (TASK-026) do not have to wait for the organizer's stories.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Browse upcoming events

As a visitor, I want to see which events are coming up and look at one of them, so that I can decide where to go.

**Independent Test**: With two published events, a draft and an event that has started, ask for the list without logging in: it holds the two published ones, the earlier one first. Ask for one of them by its ID, and then for the draft: the first answers with the event, the second with 404.

**Acceptance Scenarios**:

"An error" below means an answer in the format of [feature 006](../006-error-format/spec.md) (its FR-001). "Upcoming" means that the start time has not come yet.

1. **AC-23.1** **Given** published events that are upcoming, **When** a visitor without an account asks for the list, **Then** they receive status 200 with the events, the earliest start first. Each one has exactly its ID, name, venue, start time in UTC, how it is sold (by seat or by section) and the most seats one order may take. Nothing tells who the organizer is.
2. **AC-23.2** **Given** a draft that is upcoming and a published event that has started, **When** a visitor asks for the list, **Then** neither is in it.
3. **AC-23.3** **Given** more upcoming events than one page holds, some of them starting at the same moment, **When** a visitor asks for a page and then follows each answer to the next one until there is none, **Then** they receive every event exactly once and in order, also when another event is published in between. A page holds 20 events, or as many as they ask for, from 1 to 100.
4. **AC-23.4** **Given** a request for the list with a page size outside these limits, with a text for the next page that cannot come from an answer, or with a parameter that the operation does not know, **When** a visitor sends it, **Then** they receive an error with status 400 and code `VALIDATION_FAILED` that names every wrong parameter and repeats none of their values.
5. **AC-23.5** **Given** a published event, **When** a visitor asks for it by its ID, **Then** they receive status 200 with the same details as in the list, also after the event has started.
6. **AC-23.6** **Given** a draft, or an ID that no event has, **When** anyone asks for it, **Then** both receive the same error with status 404 and code `NOT_FOUND`, in which only the correlation ID differs. A text that is no ID gets status 400 and code `VALIDATION_FAILED`.

### Edge Cases

- **There are no upcoming events**: status 200 with an empty list, and no next page.
- **An event starts while a visitor goes through the pages**: it is missing from the pages they ask for after that. All others still come exactly once.
- **An event is published while a visitor goes through the pages**: it appears if it belongs on a page they have not asked for yet. Otherwise they see it when they start again.
- **A visitor comes back to a page after its events have started**: they receive the upcoming events from the beginning.
- **A logged-in caller** receives the same answers as a visitor. An organizer also gets a 404 for their own draft; Phase 3 brings a way to open drafts again.
- **A name or venue with accents, or with text that looks like HTML**, comes back as it was stored. The client has to show it as text.
- **The database cannot be reached**: status 500 with code `INTERNAL_ERROR`.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: Everyone MUST be able to list the upcoming published events and to see one published event, without an account (AC-23.1, AC-23.5).
- **FR-002**: A draft MUST NOT appear in any answer, and no answer may tell that it exists (AC-23.2, AC-23.6).
- **FR-003**: An event MUST leave the list when its start time comes, and MUST stay available by its ID (AC-23.2, AC-23.5).
- **FR-004**: The list MUST be ordered by start time, and by ID between events that start at the same moment (AC-23.1, AC-23.3).
- **FR-005**: The list MUST come in pages of 20 events by default and 100 at most, and each answer MUST say how to get the next page, or that there is none. Going through all pages MUST NOT repeat or skip an event (AC-23.3).
- **FR-006**: Every parameter MUST be checked before the database is asked (AC-23.4, AC-23.6).
- **FR-007**: No answer may hold the ID of the organizer (AC-23.1).
- **FR-008**: Only the part of the system that owns events may read or write them. Other parts ask it. This is recorded in ADR 0009, because every story of Phase 1 depends on it.

This story adds no error code.

### Key Entities

- **Event**: something that takes place once, at one venue, at one start time. It belongs to the organizer who created it, is a draft or published, is sold by seat or by section, and limits how many seats one order may take. The venue is only a text.

## Success Criteria _(mandatory)_

- **SC-001**: Going through the pages of a list with several events at the same moment, with every page size from 1 to the number of events, returns each event exactly once and in order.
- **SC-002**: 0 answers in the test suite hold a draft or the ID of an organizer.
- **SC-003**: In a list of 10,000 events, at most 10 of them at the same moment, every page of 100 reads fewer than 120 rows from the database, the last page like the first.

## Out of Scope

- Sections, prices, seats, and whether any are left: TASK-024.
- Creating and publishing an event: TASK-025 and TASK-027.
- Searching and filtering, for example by name, venue or date. The roadmap has no story for it.
- Listing past events, or all events of one organizer. An organizer's own drafts come in Phase 3.
- Changing or withdrawing an event. No phase has this yet (Phase 1 design, §8).
- Caching the list, and limiting how often someone may ask: Phase 2, together with Redis.
- The page that shows the list: Phase 3.

## Assumptions

- **The answer says how an event is sold and how many seats an order may take**, although nobody can book yet. A client needs both as soon as it shows the seat map, and TASK-024 and TASK-025 can then start side by side without changing this table.
- **An unknown parameter is refused**, as an unknown field in a body is. A misspelled `limit` would otherwise look as if it worked.
- **Whether an event is upcoming is decided by the clock of the API**, not of the database. A few milliseconds do not matter for a list. Holding a seat uses the clock of the database (design, §4).
