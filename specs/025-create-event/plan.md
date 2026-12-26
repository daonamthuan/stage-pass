# Implementation Plan: US-25 Create an event as a draft

**Branch**: `feature/025` | **Date**: 2026-12-26 | **Spec**: [spec.md](spec.md)

## Summary

`POST /events` stores an event as a draft for the organizer in the access token, and answers with the event and its ID. It is the first operation that writes to the table `events`. The table, the role check and the operations that hide drafts are on `main` already, so this story adds the rules for the input, one insert and an answer that shows the status.

## Technical Context

**Language/Version**: TypeScript 6.0 on Node.js 26

**Primary Dependencies**: NestJS 12.6, Prisma 7.10, Zod 4. Nothing new.

**Storage**: PostgreSQL 18, the table `events` of TASK-023. No migration.

**Testing**: Jest 30, Supertest 7, Testcontainers 12

**Constraints**: no rate limit before Phase 2 (Complexity Tracking).

**Scale/Scope**: about 13 files and 410 added lines, about 105 of them for the contract, 75 for code and 230 for tests. That is inside the size guide of 30 files and 800 lines.

## Constitution Check

| Principle                           | Result | Why                                                                                                                                                                                |
| ----------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I. Spec first                       | ✅     | No code before gate 1. "What was checked" ran in a scratch folder and a throwaway database.                                                                                        |
| II. Contract-first                  | ✅     | The operation goes into the shared contract first. The request schema and the answer are tied to the generated types.                                                              |
| III. Every AC is tested             | ✅     | See "Tests".                                                                                                                                                                       |
| IV. Correctness before performance  | –      | No seat is sold or held here. The limit of 1 to 10 seats per order, on which holds rely, is checked by the API and by the database.                                                |
| V. Evolve in stages                 | ✅     | Inside the module `events`, on Postgres only.                                                                                                                                      |
| VI. Explicit state machines         | ✅     | Creating is the only way into `draft` (design, §3), and no state comes before it. The request cannot name a status. TASK-027 adds the function that decides about the next change. |
| VII. Reliable messaging             | –      | None in this story.                                                                                                                                                                |
| VIII. Observability is part of done | ⚠️     | Every request has its line with the correlation ID. No traces or metrics yet: see Complexity Tracking.                                                                             |
| IX. Simplicity                      | ✅     | One operation with one insert. No migration, no new error code, no new dependency.                                                                                                 |
| Security                            | ⚠️     | Role checked on the server, owner taken from the token, unknown fields refused. No rate limit: below. No `Idempotency-Key`: no booking.                                            |

### Complexity Tracking

| Deviation                                                                          | Why                                                                                                                                                              | Simpler alternative rejected because                                                                  |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| SEC-API-001: no rate limit, so an organizer can store any number of drafts         | The rule asks for limits through Redis, which arrives in Phase 2. Only accounts that an admin made organizers get this far, and nothing is public before Phase 8 | A limit in memory would need a technology that is not in the tech stack, and Phase 2 would replace it |
| Principle VIII: no traces or metrics, only structured logs with the correlation ID | The roadmap brings OpenTelemetry, Prometheus and Grafana in Phase 7, as in the stories before it                                                                 | Adding them now would bring in technology ahead of its phase (Principle V)                            |

## Design

### From a request to a draft

1. `AccessTokenGuard`, then `RolesGuard` with `@Roles('organizer')`. Both run before the body is checked, so a customer or an admin gets 403 for any JSON body, and no query is made.
2. `ZodValidationPipe` checks the body against `CreateEventRequestSchema`, a strict object.
3. `EventsService.createDraft` takes the ID of the organizer from `@CurrentUser()` and the checked body, and `EventsRepository.createDraft` inserts one row. It sets `status` to `draft` itself, so a draft does not depend on the default of the column.
4. The controller answers 201 with an `OrganizerEvent`.

One insert is atomic, so there is no transaction and nothing to clean up after an error.

### The rules for the input

| Field              | Rule                                                                                                                                                                                          |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`, `venue`    | At most 200 characters as sent; then white space around it is removed; then at least 1 character is left, and no control character, no line or paragraph separator and no half of a character |
| `startsAt`         | ISO 8601 with seconds and with `Z` or an offset; turned into a date; later than now; its year in UTC is 9999 at most                                                                          |
| `sellingMode`      | `by_seat` or `by_section`                                                                                                                                                                     |
| `maxSeatsPerOrder` | A whole number from 1 to 10, sent as a number                                                                                                                                                 |

- **The length counts as sent**, so the `maxLength` of the contract is exactly what the API does. Zod counts an emoji as one character, as the contract does.
- **Control characters are refused because of the database.** Postgres cannot store the character NUL, and the caller would get a 500. Half of a character (`\ud800`) would be stored as `�`. Line breaks and tabs could be stored, but a name with them breaks every list that shows it on one line. The line and paragraph separators of Unicode (U+2028 and U+2029) break a line too, but are no control characters, so the rule names them.
- **The year 9999 needs its own rule**, although a year has four digits. `9999-12-31T23:59:59-14:00` is in the year 10000 in UTC. The API would then write the year with six digits, and its own cursor check would refuse that (plan of TASK-023, "Risks").
- **"Later than now" uses the clock of the API**, like the list of events. A few milliseconds do not matter for a rule against typing mistakes.
- New texts go into `validation-messages.ts`: one for the format of a time, and one each for a line of plain text, a time that is not in the future, and a year that is too late.

### An answer of its own

`OrganizerEvent` has the fields of `PublishedEvent` and the `status`. TASK-027 can return the same form after publishing, and the drafts of Phase 3 can use it too.

- **`PublishedEvent` stays as it is.** Its name says that a draft never has this form, and visitors do not need a status that is always `published`.
- `toOrganizerEvent` names its seven fields one by one, like `toPublishedEvent`. It does not build on it, so a field that is later added for visitors does not appear here unnoticed, and the other way round.
- **No ID of the organizer in the answer**: it is the caller.
- **`EventStatus` has both values already.** This story only ever answers `draft`, but the two states are decided (design, §3), and TASK-027 then breaks no client.
- **No `Location` header.** It would lead to `GET /events/{eventId}`, which answers 404 for a draft.

### No migration

The table has every column that this story needs. **No times of creation or change**, which TASK-023 left open: nothing in Phase 1 reads them. The story in Phase 3 that lists drafts can add them; nothing is deployed before Phase 8, so no real event is without them.

### Rejected

- **Accepting a start time in the past**, because a published event may be past too (design, §3). There, time has passed since the draft was made. Here, the event could never be sold, and nobody could correct it.
- **A default of `by_seat` and of some number of seats**: shorter requests, but the organizer cannot change either of them after noticing.
- **Limits for the length in the database**: only this operation writes a name or a venue. The check of 1 to 10 seats is there because events had to be inserted with SQL until now.

## Contract

[contracts/openapi.yaml](contracts/openapi.yaml) adds `POST /events` and the schemas `CreateEventRequest`, `OrganizerEvent` and `EventStatus`, and says in the tag `events` that organizers create events. No operation that exists changes.

The file is a copy of the shared contract of today with these additions. Only the additions go into the shared file, because "See the seat map of an event" (TASK-024) changes that file as well. It also says in the mission that a standing place counts as a seat in the whole API, so `maxSeatsPerOrder` needs no other text here.

The contract check logs in as a customer, so it reaches the 401 and the 403. TASK-034 adds an organizer, and with it the 201 and the 400.

## What was checked

In a scratch folder with the installed Zod and the types generated from the proposed contract, and against a throwaway Postgres 18:

| Question                                                             | Result                                                                |
| -------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Does the installed Zod express these rules, tied to the contract?    | Yes. It compiles, and a schema with another type for a field does not |
| How long is an emoji? And `é`, sent as `e` and a separate accent?    | 1 character; 2 characters                                             |
| Which times does Zod refuse on its own?                              | Without an offset, without seconds, 30 February, 24:00, a number      |
| Which dates pass that a cursor cannot hold?                          | `9999-12-31T23:59:59-14:00`. The rule for the year stops it           |
| What does Postgres do with NUL, a line break, half of a character?   | Error `22021`; stores it; stores `�` in its place                     |
| Does the name `<b>x</b>` or one with accents and an emoji come back? | Unchanged                                                             |

**Not checked before the approval**: the operation itself, because it does not exist yet.

## Tests

| AC      | Test                                                                        | What it does                                                                                                                                                                                                                                                                                                                                                      |
| ------- | --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-25.1 | `test/events/create-event.int-spec.ts`                                      | One event for each way of selling: 201 with exactly the seven fields, and a stored draft that belongs to the caller. White space around the name and the venue, a start time with `+07:00`, and a name with accents, an emoji and HTML. The same request twice: two IDs                                                                                           |
| AC-25.2 | `test/events/create-event.int-spec.ts`                                      | After creating a draft, the list is empty, and its ID gets the same 404 as an unknown ID, each time without a token and as its organizer (SC-003)                                                                                                                                                                                                                 |
| AC-25.3 | `test/events/create-event.int-spec.ts`                                      | A customer and an admin, each with a valid and an invalid body: 403. No token and a broken token: 401. No event is stored (SC-002)                                                                                                                                                                                                                                |
| AC-25.4 | `test/events/create-event.int-spec.ts`, `src/events/events.schemas.spec.ts` | An empty object names all five fields. All of them wrong at once: each is named, none repeated, nothing stored. A name with NUL gets 400, not 500. Unit: every limit from both sides, 200 and 201 characters, 200 emojis, only white space, a line break, a line separator, half of a character, 0, 1, 10, 11 and 1.5 seats, the text `"4"`                       |
| AC-25.5 | `test/events/create-event.int-spec.ts`, `src/events/events.schemas.spec.ts` | A start time of a second ago: 400 for `startsAt`, nothing stored. Unit, with a fixed clock: now is refused and a millisecond later is accepted; no offset, no seconds, the name of a time zone, a day that does not exist, a word and a number are refused; the last moment of the year 9999 in UTC is accepted, also written with an offset, and the next is not |
| AC-25.6 | `test/events/create-event.int-spec.ts`                                      | `status: published`, and `organizerId` with the ID of another organizer: 400 that names the field, nothing stored                                                                                                                                                                                                                                                 |

- Every error goes through `expectProblem` of feature 006.
- The organizer logs in with `logInWithRole` of TASK-010.
- The check of the public operations (AC-09.6) covers the new operation without a change: it fails if `POST /events` ever answers without a token.
- `validation-messages.spec.ts` gets a row for the new text of a time.
- For the edge case of a database that cannot be reached, `public-operations.int-spec.ts` and the tests of feature 006 cover the 500 and its format. No test stops the database during this operation.

## Project Structure

```text
packages/contracts/openapi.yaml                # + POST /events
apps/api/src/
├── common/validation/validation-messages.ts   # + four texts, + .spec.ts
└── events/
    ├── events.controller.ts                   # + create
    ├── events.schemas.ts                      # + CreateEventRequestSchema, + .spec.ts
    ├── events.service.ts                      # + createDraft
    ├── events.repository.ts                   # + createDraft
    └── organizer-event.ts                     # from a row to the answer
apps/api/test/events/create-event.int-spec.ts
README.md                                      # how to create an event
```

## When the code starts

Take in the latest `main` first. Three open pull requests touch the same files, none of them the same lines of behaviour:

- **TASK-024** (the seat map) changes the shared contract, the README and `events.module.ts`, which stays as it is here. It shares no table and no operation with this story, so neither waits for the other.
- **TASK-040** replaces the error classes and changes one line of `events.service.ts`. This story throws no error of its own.
- **TASK-039** makes "no comment" the default. The code of this story follows that from the start.

## Risks

- **An operation that forgets `@Roles()`** is open to every logged-in user, and no check finds it (plan of TASK-010). AC-25.3 is the criterion for this one.
- **A wrong date in the future is accepted**, for example 2062 instead of 2026. The answer shows the date, and the organizer can create the event again before publishing it.
- **A name of invisible characters only**, such as a zero-width space, counts as text. It harms only the event of the organizer who sends it.
- **Drafts are never deleted.** Until Phase 3, an organizer cannot even see the ones they gave up. They take little space, and no list reads them.
