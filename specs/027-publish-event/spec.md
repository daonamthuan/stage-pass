# Feature Specification: US-27 Publish an event

**Task**: TASK-027, on the branch `feature/027`

**Created**: 2026-12-27

**Status**: Draft

**Phase design**: [Phase 1](../../docs/design/phase-1.md). This story takes from it the change from `draft` to `published` (§3), and the rules for roles and for what is not yours (§5).

**Input**: "Publish an event: the event appears in the list; the check 'this event is mine'" ([Phase 1 design, §7](../../docs/design/phase-1.md#7-stories)).

## Context

An organizer can create an event (TASK-025), but it is a draft and nobody can find it. Until now it takes SQL to change that. This story lets the organizer publish it, and visitors then find it in the list (TASK-023).

Publishing is final in Phase 1: nothing makes the event a draft again, and none of its details can be changed. So the organizer checks the answer they got when they created the draft, and publishes when it is right.

This is also the first operation that changes an event which exists already, so it has to check whose event it is. Adding sections (TASK-029) and drawing the layout (TASK-031) need the same check, "this event is mine", and use the one that this story makes.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Publish a draft

As an organizer, I want to publish an event that I prepared, so that customers can find it.

**Independent Test**: As an organizer, create an event and publish it with its ID: the answer shows it as published. Without an account, ask for the list: the event is in it. Publish it again: the same answer. Try it with a draft of another organizer: 404, and nobody can find that draft.

**Acceptance Scenarios**:

"An error" below means an answer in the format of [feature 006](../006-error-format/spec.md) (its FR-001).

1. **AC-27.1** **Given** I am an organizer and have a draft that starts in the future, **When** I publish it, **Then** I receive status 200 with the event as I created it, now with the status `published`. From then on, everyone finds it without an account, in the list and by its ID.
2. **AC-27.2** **Given** I have published my event, **When** I publish it again, or send the request several times at the same moment, **Then** I receive the answer of AC-27.1 every time, and nothing about the event changes.
3. **AC-27.3** **Given** an event of another organizer, a draft or published, **When** I try to publish it, **Then** I receive the same error as for an ID that no event has, with status 404 and code `NOT_FOUND`, in which only the correlation ID differs, and the event stays as it was. A text that is no ID gets status 400 and code `VALIDATION_FAILED`.
4. **AC-27.4** **Given** I am logged in as a customer or an admin, **When** I try to publish an event, whether it exists or not, **Then** I receive an error with status 403 and code `FORBIDDEN`. Without a valid access token I receive one with status 401 and code `UNAUTHORIZED`. In all these cases a draft stays a draft.
5. **AC-27.5** **Given** I have a draft without sections, or one whose start time has passed, **When** I publish it, **Then** I receive the answer of AC-27.1. Everyone finds the first one with an empty seat map. The second one is found by its ID, but is not in the list.

### Edge Cases

- **The answer gets lost**: the organizer sends the request again and receives the same answer (AC-27.2).
- **The organizer notices a mistake after publishing**: nothing can be changed or withdrawn in Phase 1. The event stays public.
- **The organizer has lost the ID of the draft**: they cannot publish it. Phase 3 lists the drafts of an organizer.
- **An organizer has just lost the role**: their old access token can still publish their own events until it expires, at most 15 minutes after it was issued (AC-10.3). After that they get 403, also for their own events.
- **A customer goes through the pages of the list while an event is published**: as in [feature 023](../023-browse-events/spec.md), the event appears if it belongs on a page they have not asked for yet.
- **The request has a body or parameters**: it needs none. They are ignored, and the answer shows the event as it is stored. A body that is no JSON, or larger than 100 KB, is refused as in feature 006, whoever sends it.
- **The database cannot be reached**: status 500 with code `INTERNAL_ERROR`, and the event stays a draft. If it answers too late, the event may be published all the same; sending the request again is safe.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: An organizer MUST be able to publish their own draft with its ID, and nothing else is needed (AC-27.1).
- **FR-002**: Once an event is published, everyone MUST find it and its seat map by its ID, and the event in the list as long as it has not started (AC-27.1, AC-27.5).
- **FR-003**: Publishing MUST change the status and none of the details of the event (AC-27.1). As for every change, the row also records who published it and when (AC-42.3 of [feature 042](../042-audit-columns/spec.md)). Publishing again MUST leave that as it is (AC-27.2).
- **FR-004**: Publishing a published event MUST change nothing and MUST NOT be an error, also when several requests arrive at once (AC-27.2).
- **FR-005**: Only the organizer to whom the event belongs may publish it. The verified access token decides who that is. Every other organizer MUST get the answer for an event that does not exist, also when the event is public (AC-27.3).
- **FR-006**: Every caller who is not an organizer MUST be refused before the event is looked for. This includes admins (AC-27.4).
- **FR-007**: The change from draft to published MUST be the only change of the status that is possible. One place decides that, and every other change is refused (AC-27.1, AC-27.2).
- **FR-008**: Neither missing sections nor a start time that has passed may stop an organizer from publishing (AC-27.5).
- **FR-009**: A refused request MUST NOT change anything (AC-27.3, AC-27.4).

This story adds no error code.

### Key Entities

- **Event**: as in [feature 023](../023-browse-events/spec.md). This story adds the only change of its status, from draft to published.

## Success Criteria _(mandatory)_

- **SC-001**: With the README, a developer who has the account of an organizer creates an event, publishes it and sees it in the public list, without SQL.
- **SC-002**: In the test suite, 100% of the attempts of other organizers, customers, admins and callers without a token are refused, and 0 of them change an event.
- **SC-003**: In the test suite, 10 requests at the same moment to publish one draft get 10 equal answers and 0 errors.

## Out of Scope

- Adding sections, prices and seats: TASK-029. Drawing the layout: TASK-031.
- Changing, withdrawing or deleting an event, or moving it to another time. No phase has this yet (Phase 1 design, §8).
- Listing your own drafts or opening one again: Phase 3, together with the screens for organizers.
- Publishing at a time that is set in advance, and a start of the sale that is later than the publication. The roadmap has no story for them.
- Telling anyone that an event was published: Phase 4 brings the first messages.

## Assumptions

The design decides that an event may be published without sections and after its start time, and that `published` is final. It leaves these open, and this spec decides them:

- **An event that another organizer has published also gets 404**, although everyone can see it. The rule stays simple: for this operation, what is not yours does not exist. A 403 would tell the caller nothing they need.
- **What is sent in a body or as a parameter is ignored**, not refused, because the operation takes no details. When an event is created, an unknown field is refused, because the caller expects every detail to be stored. Here the answer shows what is stored.
- **The time of publication has no column of its own.** Nothing in Phase 1 shows it or sorts by it. `updated_at` has it only until a later story changes published events, so a story that needs it adds a column.
