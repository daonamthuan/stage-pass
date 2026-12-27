# Implementation Plan: US-27 Publish an event

**Branch**: `feature/027` | **Date**: 2026-12-27 | **Spec**: [spec.md](spec.md)

## Summary

`POST /events/{eventId}/publish` turns a draft of the caller into a published event and answers with it. The operations that show published events are on `main` already, so nothing else has to change for visitors. The story adds two things that later stories build on: the check "this event is mine", and the one function that decides whether an event may change its status.

## Technical Context

**Language/Version**: TypeScript 6.0 on Node.js 26

**Primary Dependencies**: NestJS 12.6, Prisma 7.10, Zod 4. Nothing new.

**Storage**: PostgreSQL 18, the table `events` of TASK-023, with the audit columns of TASK-042. No migration.

**Testing**: Jest 30, Supertest 7, Testcontainers 12

**Constraints**: no rate limit before Phase 2 (Complexity Tracking).

**Scale/Scope**: 9 files and about 390 added lines, about 40 of them for the contract, 60 for code, 280 for tests and 10 for the README. That is inside the size guide of 30 files and 800 lines.

## Constitution Check

| Principle                           | Result | Why                                                                                                                                                                |
| ----------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| I. Spec first                       | ✅     | No code before gate 1. "What was checked" ran in a scratch folder and a throwaway database.                                                                        |
| II. Contract-first                  | ✅     | The operation goes into the shared contract first. The answer is tied to the generated type.                                                                       |
| III. Every AC is tested             | ✅     | See "Tests".                                                                                                                                                       |
| IV. Correctness before performance  | –      | No seat is sold or held here. `booking` relies on `published` being final (design, §3), and this story keeps it final.                                             |
| V. Evolve in stages                 | ✅     | Inside the module `events`, on Postgres only.                                                                                                                      |
| VI. Explicit state machines         | ✅     | One function holds the table of the design (§3), and a test covers every pair of states. Only one method changes a status, and it asks that function first.        |
| VII. Reliable messaging             | –      | None in this story.                                                                                                                                                |
| VIII. Observability is part of done | ⚠️     | Every request has its line with the correlation ID. No traces or metrics yet: see Complexity Tracking.                                                             |
| IX. Simplicity                      | ✅     | One operation with one query and one update. No migration, no transaction, no new error code, no new dependency.                                                   |
| Security                            | ⚠️     | Role and owner are checked on the server, the owner against the verified token. No rate limit: below. No `Idempotency-Key`: no booking, and repeating is harmless. |

### Complexity Tracking

| Deviation                                                                          | Why                                                                                                                                                      | Simpler alternative rejected because                                                                  |
| ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| SEC-API-001: no rate limit on publishing                                           | The rule asks for limits through Redis, which arrives in Phase 2. Only organizers get this far, and each draft can be published once; the rest is a read | A limit in memory would need a technology that is not in the tech stack, and Phase 2 would replace it |
| Principle VIII: no traces or metrics, only structured logs with the correlation ID | The roadmap brings OpenTelemetry, Prometheus and Grafana in Phase 7, as in the stories before it                                                         | Adding them now would bring in technology ahead of its phase (Principle V)                            |

## Design

### From a request to a published event

1. `AccessTokenGuard`, then `RolesGuard` with `@Roles('organizer')`. Both run before the ID is checked and make no query, so a customer or an admin gets 403 for every ID.
2. `ZodValidationPipe` checks the ID against `EventParamsSchema`, which exists already.
3. `EventsService.publish` asks `getOwn` for the event, which answers 404 if it is not there for this caller.
4. If the event is published already, it is returned as it is. Otherwise `EventsRepository.changeStatus` writes the new status, and the organizer into `updated_by`.
5. The controller answers 200 with an `OrganizerEvent`, the form that creating an event returns. NestJS would answer a `POST` with 201, so the status is named: nothing is created.

There is no transaction, because there is only one write.

### "This event is mine"

`EventsService.getOwn(organizerId, eventId)` returns an `OrganizerEvent` or throws the same `NotFoundException` as `getPublished`. The query of `EventsRepository.findOwn` asks for the ID **and** the organizer. So no code has to remember to compare the two, and an event of someone else takes the same path as an ID that does not exist.

TASK-029 and TASK-031 call `getOwn` from the modules `seats` and `layouts`. The answer holds the way of selling, which both need, so they have no reason to ask for the event in another way. In Phase 5 this call becomes a request to event-service, as [ADR 0009](../../docs/adr/0009-module-boundaries.md) intends.

### The status of an event

`event-status.ts` holds the table of the design (§3) and one function, `assertStatusChange(from, to)`. It throws for every change that is not in the table. `changeStatus` in the repository calls it before it writes, and nothing else changes a status; `createDraft` sets the first one. Publishing a published event is no change: `publish` returns it before it comes to that. So no request can ask for a change that is refused, and such an error is a mistake in the code and becomes a 500.

**The update names its user** ([DB-WRITE-001](../../docs/coding-standards.md#db-write-001-every-write-names-its-user)). `publish` passes the ID of the organizer, which comes from the access token, to `changeStatus`. Prisma sets `updated_at`. The answer shows neither, because `toOrganizerEvent` lists its fields.

**It also names the status that was read**: `UPDATE … SET status = 'published', updated_by = … WHERE id = … AND status = 'draft'`. Between reading and writing, another request may have published the event. Then the update changes no row, and the time of the first one stays. That is no error, because `published` is the only state that a draft can reach, so the answer is right in both cases (AC-27.2).

### No migration

The table has every column that this story needs. The time of publication gets none of its own (spec, "Assumptions").

### Rejected

- **One update without reading first**: saves a query. But if it changes no row, the event can be unknown, someone else's or published already, and only a query tells which.
- **`update()` instead of `updateMany()`**: Prisma fails with `P2025` when the condition matches no row, so the second of two requests at the same moment would get a 500.
- **An update without the old status**: the answer is the same today, but each of several requests at the same moment would write a new `updated_at`. As soon as a later story adds another way out of `draft`, it would overwrite that without a word.
- **A guard for "this event is mine"**: it would read the event and throw it away, and the service would read it again. It would also have to know the database of `events` from the modules `seats` and `layouts`.
- **Refusing an event without sections, or one that has started**: the design allows both (§3). Sections can follow, and an event that has started is not listed or sold.

## Contract

[contracts/openapi.yaml](contracts/openapi.yaml) adds `POST /events/{eventId}/publish`. It needs no new schema. The tag `events` and the text of `POST /events` now say that a draft stays one until its organizer publishes it; the behaviour of that operation does not change. The shared answer `InvalidParameters` no longer says that a parameter which is not known is an error: this operation ignores such parameters, as the two that show one event and its seat map do. Only the list refuses them, and its own text says so.

The file is a copy of the shared contract of 2026-12-27 with these changes. Only the changes go into the shared file, because "Stay logged in" (TASK-012) and "Hold a seat" (TASK-026) have added to it since then.

The contract check logs in as a customer, so it reaches the 401 and the 403. TASK-034 adds an organizer, and with it the other answers.

## What was checked

On 2026-12-27, before TASK-042, with the types generated from the proposed contract, and against a throwaway Postgres 18 with the migrations of that day:

| Question                                                             | Result                                                               |
| -------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Does the proposed contract give valid types?                         | Yes. The 200 is an `OrganizerEvent`                                  |
| Does one query ask for the ID and the organizer?                     | Yes. For another organizer it finds nothing                          |
| 10 changes of one draft at the same moment, 20 times: how many rows? | Always 1 for one of them and 0 for the nine others, without an error |
| What else does the change touch?                                     | Nothing: the other columns and another draft stay the same           |
| What does `update()` do with an event that is not a draft any more?  | Fails with `P2025`                                                   |

**Not checked before the approval**: the operation itself, because it does not exist yet.

## Tests

| AC      | Test                                                                       | What it does                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-27.1 | `test/events/publish-event.int-spec.ts`, `src/events/event-status.spec.ts` | Two drafts created through the API, one of them published: 200 with the same details and `published`. Without a token, the list holds exactly this event, and its ID finds it. In the database, only this one has changed, and only its status and `updated_at`. A request that also sends a body with another name and `status: draft`, and a parameter: the same result, because both are ignored. Unit: draft to published is allowed |
| AC-27.2 | `test/events/publish-event.int-spec.ts`, `src/events/event-status.spec.ts` | Published once more: the same answer, and the same row. 10 requests at the same moment: 10 times 200 with the same answer (SC-003). A request that finds the event published only when it writes: the same answer, and the row stays as the first one wrote it. Unit: the three other pairs of states are refused                                                                                                                        |
| AC-27.3 | `test/events/publish-event.int-spec.ts`                                    | A draft and a published event of another organizer, and an unknown ID: the same 404 without the correlation ID, and the rows stay the same (SC-002). Then the other organizer publishes their draft, so the 404 was not about the event. `abc` as an ID: 400                                                                                                                                                                             |
| AC-27.4 | `test/events/publish-event.int-spec.ts`                                    | A customer and an admin, each with a draft that names their own account as its organizer, and with an unknown ID: 403. No token and a broken token: 401. Every draft stays a draft (SC-002)                                                                                                                                                                                                                                              |
| AC-27.5 | `test/events/publish-event.int-spec.ts`                                    | A draft without sections: published, in the list, and its seat map is empty. A draft that started a second ago: published, found by its ID, not in the list                                                                                                                                                                                                                                                                              |

- Every error goes through `expectProblem` of feature 006.
- **The 10 requests of AC-27.2 really meet.** Sent at once without more, the first one has written before the others read, and the test passes with an update that fails for the second request too. So the test locks the row, waits with `test/support/locks.ts` of TASK-012 until all 10 requests have read the draft and wait to write, and then lets them go.
- **A request that comes second leaves the row alone.** The test publishes the draft from outside, as the test user, while a request waits to write. Afterwards the row still names the test user and the first time.
- **AC-42.3 has a test here too**, for FR-003. The test user puts a draft into the database and its organizer publishes it. So the row shows that `updated_by` changes to the organizer, that `created_by` stays, and that `updated_at` is later.
- Accounts come from `logInWithRole` of TASK-010, and drafts that the API would not create from `createEvent` in `test/support/events.ts`.
- **The drafts in AC-27.4 belong to the caller**, so only the role can be the reason for the 403. This is also what happens to an organizer who lost the role.
- The check of the public operations (AC-09.6) covers the new operation without a change: it fails if it ever answers without a token.
- For the edge case of a database that cannot be reached, `public-operations.int-spec.ts` and the tests of feature 006 cover the 500 and its format. No test stops the database during this operation.

## Project Structure

```text
packages/contracts/openapi.yaml                # + POST /events/{eventId}/publish
apps/api/src/events/
├── event-status.ts                            # which change of the status is allowed, + .spec.ts
├── events.controller.ts                       # + publish
├── events.service.ts                          # + getOwn, publish
└── events.repository.ts                       # + findOwn, changeStatus
apps/api/test/events/publish-event.int-spec.ts
README.md                                      # how to publish an event
docs/tasks.md                                  # done
```

## Other stories

- **"Record who created and changed every row" (TASK-042)** was merged before this story, as the owner decided on 2026-12-28. Because of it, publishing names its user, and FR-003 says so.
- **"Stay logged in" (TASK-012)** was merged before this story too. It adds a way to renew an access token. What a verified token says stays the same.
- **"Hold a seat" (TASK-026)** was merged before this story too. It asks `events` whether an event is published, with `getPublished`, which stays as it is here.

## Risks

- **An operation of a later story that forgets `getOwn`** would let every organizer change the events of all others, and no check finds it. TASK-029 and TASK-031 each need an AC like AC-27.3. They pass on the ID that `@CurrentUser()` gives them, without a cast: Prisma leaves out a condition that is `undefined`, and `getOwn` would then find the event of anyone. The table of the design (§5) marks these operations with "own event".
- **A later way to withdraw or move an event** breaks two things that rely on `published` being final: `booking` checks the event without a lock (design, §3), and here an update that changes no row counts as published. The story that adds it has to revisit both.
- **An event with a mistake stays public**, because nothing can be changed. The README says so before the command.
