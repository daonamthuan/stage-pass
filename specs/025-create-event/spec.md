# Feature Specification: US-25 Create an event as a draft

**Task**: TASK-025, on the branch `feature/025`

**Created**: 2026-12-26

**Status**: Draft

**Phase design**: [Phase 1](../../docs/design/phase-1.md). This story takes from it what an organizer decides about an event (§2), the state `draft` (§3), and the rules for roles and for what nobody may see (§5).

**Input**: "Create an event as a draft: name, venue, start time, how it is sold, most seats per order; only organizers" ([Phase 1 design, §7](../../docs/design/phase-1.md#7-stories)).

## Context

Visitors can browse events (TASK-023), but until now an event gets into the system only with SQL. This story lets an organizer create one.

A new event is a draft, and nobody can find it. The organizer first adds the sections with their prices (TASK-029) and then publishes the event (TASK-027). Both need the ID of the event. In Phase 1 an organizer cannot open a draft again, so the answer of this story is the only place that shows the ID.

Phase 1 also has no way to change an event. Whoever makes a mistake leaves the draft unpublished and creates a new event. So this story checks every detail before it stores anything.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Create a draft

As an organizer, I want to create an event that nobody can see yet, so that I can prepare it before the sale starts.

**Independent Test**: As an organizer, create an event: the answer shows it as a draft, with an ID. Ask for the list and for that ID, without a token and as the organizer: the list does not have it, and the ID gets 404. Try to create one as a customer: 403, and nothing is stored.

**Acceptance Scenarios**:

"An error" below means an answer in the format of [feature 006](../006-error-format/spec.md) (its FR-001).

1. **AC-25.1** **Given** I am an organizer, **When** I create an event with a name, a venue, a start time in the future, how it is sold (`by_seat` or `by_section`) and the most seats one order may take (1 to 10), **Then** I receive status 201 with exactly its ID, name, venue, start time in UTC, status `draft`, how it is sold and the most seats per order. The event is stored with these details and belongs to the account that my access token names. White space around the name and the venue is gone.
2. **AC-25.2** **Given** I created a draft, **When** anyone, also I myself, asks for the list of events or for this event by its ID, **Then** it is not in the list, and its ID gets the same error as an ID that no event has, with status 404 and code `NOT_FOUND`.
3. **AC-25.3** **Given** I am logged in as a customer or an admin, **When** I try to create an event, valid or not, **Then** I receive an error with status 403 and code `FORBIDDEN`. Without a valid access token I receive one with status 401 and code `UNAUTHORIZED`. In all these cases no event is stored.
4. **AC-25.4** **Given** I am an organizer, **When** a detail is missing, the name or the venue is empty, longer than 200 characters or not one line of plain text, the way of selling does not exist, or the most seats per order is not a whole number from 1 to 10, **Then** I receive an error with status 400 and code `VALIDATION_FAILED` that names every invalid field and repeats none of their values, and no event is stored.
5. **AC-25.5** **Given** I am an organizer, **When** the start time is not in the future, does not say its offset from UTC, is no date and time that exists, or is later than the year 9999 in UTC, **Then** I receive the error of AC-25.4 for this field, and no event is stored.
6. **AC-25.6** **Given** an otherwise valid request that also has a field the operation does not know, such as `status: published` or the ID of another organizer, **When** I send it, **Then** I receive the error of AC-25.4 for this field, and no event is stored.

### Edge Cases

- **The same request twice** makes two drafts with different IDs. Nothing about an event has to be unique, and a draft that is never published disturbs nobody.
- **The answer gets lost**: the organizer does not learn the ID and creates the event again. The first draft stays in the database, and nobody sees it.
- **The start time passes while the event is a draft**: it stays a draft. The design (§3) says what happens if it is published then: it is neither listed nor sold.
- **A name or venue with accents, an emoji, or text that looks like HTML** is stored and returned as it was sent. The client has to show it as text.
- **What is not one line of plain text**: a line break, a tab or another control character in the middle, or half of a character that takes two parts. The database cannot store all of these, or would change them without saying so.
- **How characters are counted**: as sent, with the white space around them. An emoji is one character. An accent that a device sends separately counts as one more, as in [feature 007](../007-register-account/spec.md).
- **How a start time is written**: as `2027-05-01T19:30:00+07:00`, or with `Z` for UTC. The seconds have to be there, and the name of a time zone, such as `Asia/Ho_Chi_Minh`, is not accepted. More than milliseconds are cut off.
- **Several mistakes at once**: every invalid or unknown field is named in one answer.
- **Someone has just become an organizer**: they have to log in again first, because the role counts from the next login on (AC-10.3).
- **An organizer has just lost the role**: their old access token can still create events until it expires, at most 15 minutes after it was issued (AC-10.3). What they created stays theirs.
- **A body that is no JSON, or larger than 100 KB**: refused as in feature 006, whoever sends it.
- **The database cannot be reached**: status 500 with code `INTERNAL_ERROR`, and no event is stored. If it answers too late, the draft may be stored all the same; sending the request again then makes a second one.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: Organizers MUST be able to create an event with a name, a venue, a start time, a way of selling and the most seats per order. All five MUST be given; none has a default (AC-25.1, AC-25.4).
- **FR-002**: The event MUST belong to the account that the verified access token names, and nothing else in the request may choose another one (AC-25.1, AC-25.6).
- **FR-003**: Every new event MUST be a draft. No request may create a published event (AC-25.1, AC-25.6).
- **FR-004**: A new draft MUST NOT appear in the list, and asking for it by its ID MUST look the same as asking for an event that does not exist, also for its organizer (AC-25.2).
- **FR-005**: Every caller who is not an organizer MUST be refused before any detail of the event is looked at. This includes admins (AC-25.3).
- **FR-006**: A name and a venue MUST each be one line of plain text with at most 200 characters as sent. White space around them is removed, and something MUST be left (AC-25.1, AC-25.4).
- **FR-007**: A start time MUST say its offset from UTC, MUST be in the future when the event is created, and MUST NOT be later than the year 9999 in UTC. It is stored and returned as the same moment in UTC (AC-25.1, AC-25.5).
- **FR-008**: A refused request MUST NOT store anything (AC-25.3 to AC-25.6). If the details are the reason, the error MUST name every invalid or unknown field and repeat no value (AC-25.4 to AC-25.6).

This story adds no error code.

### Key Entities

- **Event**: as in [feature 023](../023-browse-events/spec.md). This story creates it as a draft and sets the limits for its name, its venue and its start time.

## Success Criteria _(mandatory)_

- **SC-001**: With the README, a developer who has the account of an organizer creates a draft with one request.
- **SC-002**: In the test suite, 100% of the attempts of customers, admins and callers without a token are refused, and they leave 0 events behind.
- **SC-003**: In the test suite, 0 public answers show an event that was created and not published.

## Out of Scope

- Publishing the event, and the check that an event is yours: TASK-027.
- Sections, prices and seats: TASK-029. The layout: TASK-031.
- Changing, deleting or withdrawing an event. No phase has this yet (Phase 1 design, §8).
- Listing your own drafts or opening one again: Phase 3, together with the screens for organizers.
- An end time, a description, a picture or a category. The roadmap has no story for them.
- Limiting how many events an organizer may create or how often: Phase 2 brings rate limits, together with Redis.

## Assumptions

The design leaves these open, and this spec decides them:

- **A start time that is not in the future is refused.** Such an event could never be listed or sold, and the organizer cannot correct the date later. So it is almost certainly a typing mistake, and the best moment to say so is now. The clock of the API decides, as it does for the list of events.
- **200 characters** for the name and for the venue. That leaves room for a long title, or for a venue with its full address, and keeps a page of 100 events small.
- **How the event is sold and the most seats per order have no default**, because neither can be changed later. An organizer should not find out after publishing that the platform chose for them.
- **A start time without an offset from UTC is refused**, because the API would have to guess the time zone. Only the moment is kept, not the offset that was sent. A client shows it in the time zone it chooses.
- **An unknown field is refused**, as in every request so far. A `status: published` that is ignored would look as if it had worked.
- **The times of creation and change are not stored.** Nothing in Phase 1 shows them or sorts by them. The story that lists drafts can add them.
