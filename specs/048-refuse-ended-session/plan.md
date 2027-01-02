# Implementation Plan: US-48 Refuse changes once the session has ended

**Branch**: `feature/048` | **Date**: 2027-01-02 | **Spec**: [spec.md](spec.md)

## Summary

The four operations that change something for a logged-in user get `@RequiresOpenSession()`. A third global guard sees it, reads the session that `sid` in the access token names, and answers 401 if it has ended. A test calls every operation that is no `GET` with the token of a session that does not exist, so it finds one without the decorator.

[ADR 0004](../../docs/adr/0004-authentication-tokens-and-password-hashing.md) had decided against a database read. The spec commit changes it, with the reasons.

## Technical Context

**Language/Version**: TypeScript 6.0 on Node.js 26

**Primary Dependencies**: NestJS 12.6, Prisma 7.10. Nothing new.

**Storage**: PostgreSQL 18. No migration: the session is found by its primary key.

**Testing**: Jest 30, Supertest 7, Testcontainers 12

**Constraints**: one more read for each change, on the way to every booking (NFR-02, measured in Phase 2).

**Scale/Scope**: about 17 files and 260 added lines, about 15 of them for the contract, 50 for code and 195 for tests. That is inside the size guide.

## Constitution Check

| Principle                           | Result | Why                                                                                                                              |
| ----------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------- |
| I. Spec first                       | ✅     | No code before gate 1.                                                                                                           |
| II. Contract-first                  | ✅     | No new operation, status or schema. The descriptions say what changes, and go into the shared contract first.                    |
| III. Every AC is tested             | ✅     | See "Tests".                                                                                                                     |
| IV. Correctness before performance  | ✅     | The check adds a read to holding a seat and leaves its transaction as it is.                                                     |
| V. Evolve in stages                 | ✅     | Postgres only. Redis is not needed for this.                                                                                     |
| VI, VII. State machines, messaging  | –      | None in this story.                                                                                                              |
| VIII. Observability is part of done | ⚠️     | A refused change has its request line with status 401 and the correlation ID. No traces or metrics yet: see Complexity Tracking. |
| IX. Simplicity                      | ✅     | One decorator, one guard, one method.                                                                                            |
| Security                            | ✅     | Closes changes to a token that is left after a logout. Fails closed: without an answer of the database, nothing changes.         |

### Complexity Tracking

| Deviation                                                                          | Why                                                                                              | Simpler alternative rejected because                                       |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| Principle VIII: no traces or metrics, only structured logs with the correlation ID | The roadmap brings OpenTelemetry, Prometheus and Grafana in Phase 7, as in the stories before it | Adding them now would bring in technology ahead of its phase (Principle V) |

## Design

### From an access token to a change

1. `AccessTokenGuard` checks the token, without the database, as before.
2. `RolesGuard` compares the role, without the database, as before.
3. `OpenSessionGuard` is new. Without `@RequiresOpenSession()` it lets the request through. With it, it asks `SessionsRepository.isOpen(sessionId)` and throws the same `UnauthorizedException` as the first guard if the answer is no.
4. Only then is the body checked and the operation runs. So an invalid body also gets 401 (AC-48.1).

- **The order of the guards matters.** With the wrong role, a request gets 403 without a database read, as AC-10.2 tests it without a database.
- **`isOpen` uses the rule that refreshing uses**: no `revoked_at`, and `expires_at` not reached. The function for it exists in the repository already. A session that is not found is not open.
- **The read happens before the transaction that holds seats**, and gives its connection back. It therefore cannot block holds that wait for each other ([plan of TASK-026](../026-hold-seat/plan.md)).
- **A decorator for a public operation is a mistake** and throws, like `@Roles()` on one.
- **Between the check and the write** the session can end. For a logout this is a change that came a moment earlier. TASK-019 must do more, because a seat held after the orders were cancelled would stay held.

### Which operations

| Operation                        | Check | Why                                                      |
| -------------------------------- | ----- | -------------------------------------------------------- |
| `POST /orders`                   | yes   | Takes seats from others                                  |
| `POST /events`                   | yes   | Writes in the name of the organizer                      |
| `POST /events/{eventId}/publish` | yes   | Everyone sees it, and nothing takes it back              |
| `PUT /users/{userId}/role`       | yes   | Gives rights to others                                   |
| `POST /auth/logout-all`          | no    | Must succeed when it is repeated, and only ends sessions |
| `GET /users/me`                  | no    | Reads                                                    |

### What changes for a deleted admin

Feature 010 answers 403 to the token of an admin whose account does not exist any more. Its session is deleted together with the account, so the new guard answers 401 first. Nothing deletes accounts today. The spec commit marks that edge case as superseded, and its test expects 401 from now on. The check of the stored role stays: it is what stops a former admin whose session is open (AC-10.5).

### Rejected

- **Checking in the guard for every request that is no `GET`, without a decorator**: nobody could forget it. But whoever reads the controller would not see it, and the exception would still need a mark. With the test of AC-48.5, forgetting is found as well.
- **Checking every request**: also closes reading. The owner decided against it for now (ADR 0004).
- **Calling the check in each service**: it would be mixed with the rules of the operation, and the services of `events` and `booking` would have to know sessions.
- **Reading the session and the stored role together**: it would also end the old role at once, but that changes AC-10.3 and is another story.

## Contract

[contracts/openapi.yaml](contracts/openapi.yaml) is the shared file with new descriptions: the four operations, both ways to log out, the 401 and the access token. No operation, status or schema changes.

## What was checked

By reading the code and the tests on `main`:

- `sid` is in every access token, and its format is checked.
- `createCaller` in `test/support/booking.ts` signs tokens for a session that is not stored. It has to store one, or every hold in the tests gets 401.
- All other tests that change something log in through the API, except those in `roles.int-spec.ts`, which run without a database and keep their results.

**Not checked before the approval**: how much time the read takes. The k6 benchmark of Phase 2 measures the whole booking.

## Tests

In the new file `test/auth/open-session.int-spec.ts`, unless another file is named.

| AC      | What the test does                                                                                                                                                                                                                                                                                                                                                                           |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-48.1 | For each of the four changes: log in with the right role, log out, send the change with the access token. 401 `UNAUTHORIZED`, and the same with an invalid body. The stored events, orders, seats and roles are as before                                                                                                                                                                    |
| AC-48.2 | For each of the four changes: the same after logging out everywhere, after the second use of a refresh token, and after the end of the 7 days, which is set in the database. The body of the answer is the one of a token that is not valid, apart from the correlation ID                                                                                                                   |
| AC-48.3 | Two logins. After logging out on one, each of the four changes works with the other. It also works with an access token from before a refresh of its session                                                                                                                                                                                                                                 |
| AC-48.4 | After logging out: `GET /users/me` gets 200 with the account, and logging out everywhere gets 204                                                                                                                                                                                                                                                                                            |
| AC-48.5 | Calls every operation that is neither public nor a `GET`, with an access token for each of the three roles whose session does not exist. An operation passes if each answer is 401 or 403, and at least one is 401. The ones that do not pass are exactly the approved list. A controller of the test with one operation that has the decorator and one that does not shows that it can fail |

- **A database that cannot be reached**: `test/auth/roles.int-spec.ts` shows already that an admin then gets 500, and now it is the new guard that fails.
- **A public operation with the decorator** stays closed: added to `test/auth/roles.int-spec.ts`, next to the same test for `@Roles()`.
- **The list of all operations** comes from `operationsOf` in `test/auth/public-operations.int-spec.ts`, which moves to `test/support/operations.ts`.

## Project Structure

```text
packages/contracts/openapi.yaml                # descriptions
apps/api/src/
├── auth/
│   ├── auth.module.ts                         # + the guard, after RolesGuard
│   ├── open-session.guard.ts                  # new
│   └── sessions/sessions.repository.ts        # + isOpen
├── common/access/requires-open-session.decorator.ts   # new
├── booking/orders.controller.ts               # + @RequiresOpenSession()
├── events/events.controller.ts                # + @RequiresOpenSession(), twice
└── users/users.controller.ts                  # + @RequiresOpenSession()
apps/api/test/
├── support/booking.ts                         # createCaller stores its session
├── support/operations.ts                      # moved here
├── auth/open-session.int-spec.ts              # new
├── auth/public-operations.int-spec.ts         # uses the moved helper
├── auth/roles.int-spec.ts                     # + a public operation
└── users/change-role.int-spec.ts              # a deleted admin gets 401
README.md
docs/adr/0004-…, docs/tasks.md, specs 010, 012, 020, 041   # with the spec
```

## Open at the same time

- **TASK-029** (add a section, PR 50) brings `POST /events/{eventId}/sections`, which is a change. Whoever merges second adds the decorator; the test of AC-48.5 fails until then.
- **TASK-030** (see my orders, PR 49) only reads. It changes `orders.controller.ts` and `test/support/booking.ts` too, which a rebase solves.
- Writing the code after both are merged avoids this work.

## Risks

- **An operation that changes something behind a `GET`** would not be found by the test. REST forbids it, and none exists.
- **A user may think that a thief sees nothing any more** after logging out everywhere. The contract says that reading goes on for up to 15 minutes.
- **The read is on the way to every booking.** It is one row by its primary key. If the benchmark of Phase 2 shows that it costs too much, a cache in Redis can answer it, and the guard is the only place to change.
