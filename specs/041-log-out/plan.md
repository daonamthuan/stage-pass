# Implementation Plan: US-41 Log out

**Branch**: `feature/041` | **Date**: 2026-12-30 | **Spec**: [spec.md](spec.md)

## Summary

`POST /auth/logout` finds the session of the refresh token and sets its `revoked_at`, if the session is still open. Every refresh reads this column already (TASK-012), so nothing else has to change. The answer is always 204.

[ADR 0004](../../docs/adr/0004-authentication-tokens-and-password-hashing.md) already decides how a session ends, also for logging out. It does not change.

## Technical Context

**Language/Version**: TypeScript 6.0 on Node.js 26

**Primary Dependencies**: NestJS 12.6, Prisma 7.10, Zod 4. Nothing new.

**Storage**: PostgreSQL 18. No migration.

**Testing**: Jest 30, Supertest 7, Testcontainers 12

**Constraints**: no rate limit before Phase 2 (Complexity Tracking).

**Scale/Scope**: about 13 files and 350 added lines, about 45 of them for the contract, 75 for code and 230 for tests. That is inside the size guide.

## Constitution Check

| Principle                           | Result | Why                                                                                                                                                        |
| ----------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I. Spec first                       | ✅     | No code before gate 1. "What was checked" used a throwaway database and no project code.                                                                   |
| II. Contract-first                  | ✅     | The operation goes into the shared contract first. The request schema is tied to the generated type.                                                       |
| III. Every AC is tested             | ✅     | See "Tests". The requests at the same moment run against a real Postgres.                                                                                  |
| IV. Correctness before performance  | ✅     | One conditional update in Postgres decides which request ends the session.                                                                                 |
| V. Evolve in stages                 | ✅     | Postgres only, nothing new.                                                                                                                                |
| VI, VII. State machines, messaging  | –      | None in this story. A session has no status column (plan of TASK-012).                                                                                     |
| VIII. Observability is part of done | ⚠️     | The end of a session has a security event, every call its request line, both with the correlation ID. No traces or metrics yet: see Complexity Tracking.   |
| IX. Simplicity                      | ✅     | One operation, one service and one repository function. What ends a session is written once, for the second use and for logging out.                       |
| Security                            | ⚠️     | The answer does not tell whether a token was real. No `Idempotency-Key`: this is no booking or payment. A public endpoint without a rate limit: see below. |

### Complexity Tracking

| Deviation                                                                          | Why                                                                                                                       | Simpler alternative rejected because                                                                  |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| SEC-API-001: a public endpoint without a rate limit                                | As for the refresh: limits arrive with Redis in Phase 2. Nobody can guess a refresh token, and a wrong one costs one read | A limit in memory would need a technology that is not in the tech stack, and Phase 2 would replace it |
| Principle VIII: no traces or metrics, only structured logs with the correlation ID | The roadmap brings OpenTelemetry, Prometheus and Grafana in Phase 7, as in the stories before it                          | Adding them now would bring in technology ahead of its phase (Principle V)                            |

## Design

### From a refresh token to an ended session

1. `ZodValidationPipe` with `LogoutRequestSchema`: the same strict object as for the refresh, so both share the rule for the token.
2. `LogoutService` calls `SessionsRepository.endByToken`, one transaction:

   | Step | What happens                                                                | Otherwise         |
   | ---- | --------------------------------------------------------------------------- | ----------------- |
   | 1    | Find the token by its digest, with its session                              | No session to end |
   | 2    | Set `revoked_at` of the session, if it is empty and the 7 days are not over | No session to end |

3. If this request ended the session, the service writes the security event after the commit. The controller answers 204 either way.

- **`used_at` of the token is not read**: a used token still names its session (AC-41.2).
- **The transaction asks for `READ COMMITTED` itself**, like the refresh. On a database that defaults to `REPEATABLE READ`, those who come second would get an error of Postgres, and so a 500. The constant of the refresh gets a name that fits both.
- **Ending a session moves into one private function**, which the second use of a refresh token and logging out share. TASK-020 and TASK-019 end all sessions of an account and can build on it.
- **The write names the user of the session** in `updated_by` ([DB-WRITE-001](../../docs/coding-standards.md#db-write-001-every-write-names-its-user)): without an access token, it is the account that the write is about.

### Logging out and refreshing at the same moment

Neither waits for the other, and no lock is needed. A refresh that has read the open session finishes and returns a new refresh token. Logging out sets `revoked_at` in the meantime. The new token is refused at its first use, because every refresh reads `revoked_at` first (ADR 0004).

The access token that this refresh returns works for its 15 minutes, like any other that was issued before the end.

### The security event

`auth.logout.succeeded`, with `outcome: success`, `userId` and `sessionId`, through the `SecurityEventLogger`, which no log level silences. The name follows `auth.login.succeeded`.

### Rejected

- **Naming the session by the access token**: it has often expired when someone logs out, and the user would have to refresh in order to log out.
- **401 for a token that does not work**: an app would have to handle an error whose only meaning is that it is done, and the answer would tell which tokens are real.
- **Deleting the session**: the second use of one of its tokens could not be told from an unknown token any more, and the time of the end would be lost.

## Contract

[contracts/openapi.yaml](contracts/openapi.yaml) is the shared file with `POST /auth/logout` and the schema `LogoutRequest`. No operation that exists changes.

The operation is public and answers 204 to any text, so the contract check reaches its 204 and its 400 without a login.

## What was checked

With SQL in a throwaway Postgres 18 with the migrations of `main`, no project code. The database defaulted to `REPEATABLE READ`. In the first two rows, another transaction held the row of the session until all 10 requests waited for it.

| Question                                                    | Result                                                                          |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------- |
| 10 requests to log out, as designed                         | 1 ends the session, 9 find nothing to end                                       |
| The same without asking for `READ COMMITTED`                | 1 ends the session, **9 fail with `could not serialize access`**                |
| Logging out while a refresh waits after reading the session | Logging out does not wait. The refresh then succeeds, and the session has ended |

**Not checked before the approval**: the same through HTTP and Prisma. The tests of AC-41.5 show it.

## Tests

In the new file `test/auth/logout.int-spec.ts`, on a database that defaults to `REPEATABLE READ`, unless another file is named.

| AC      | Test                                                                              | What it does                                                                                                                                                                                                                                                                                                                       |
| ------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-41.1 | `test/auth/logout.int-spec.ts`, `test/auth/public-operations.int-spec.ts`         | 204 with an empty body. The refresh token then gets 401 `INVALID_REFRESH_TOKEN`. The stored session has an end and names its user as the one who changed it. The same with a broken access token sent along. The access token of the session still opens the own account. The operation joins the list of public ones              |
| AC-41.2 | `test/auth/logout.int-spec.ts`                                                    | Refresh, then log out with the first token: 204, and the newest token gets 401                                                                                                                                                                                                                                                     |
| AC-41.3 | `test/auth/logout.int-spec.ts`                                                    | Two sessions of one account and one of another: after logging out of the first, the other two still refresh                                                                                                                                                                                                                        |
| AC-41.4 | `test/auth/logout.int-spec.ts`, `src/auth/auth.schemas.spec.ts`                   | A session that ended by logging out, by a second use, and after 7 days, an unknown token and a text that is none: the same 204, and the rows of all sessions are as before. Each kind of invalid body: 400 with the fields, and no value is repeated. Unit: the exact limits                                                       |
| AC-41.5 | `test/auth/logout.int-spec.ts`                                                    | 10 requests at the same moment: all 204, one end. A refresh that has read the session and waits: logging out gets 204 in the meantime, the refresh gets 200, and its new token gets 401 (SC-002)                                                                                                                                   |
| AC-41.6 | `test/auth/logout.int-spec.ts`, `test/auth/security-events-log-level.int-spec.ts` | One event with exactly the fields above, and the 10 requests write one together. Every case of AC-41.4 writes none, and neither does a commit that the database refuses: that is a 500, and the token still refreshes. The last test searches the log of the file for every token. At `LOG_LEVEL=fatal` the event is still written |

- **The tests of the same moment do not depend on luck.** The test holds the row of the session, or of the refresh token, until Postgres shows the waiting requests, and then lets go, as in feature 012. The helpers for this exist in `test/support/`.
- The end of the 7 days is set in the database, so no clock has to be replaced.
- **An access token that expired** needs no test of its own: a public operation does not read it, which the broken one shows.

## Project Structure

```text
packages/contracts/openapi.yaml                # + POST /auth/logout
apps/api/src/
├── auth/
│   ├── auth.controller.ts                     # + logout
│   ├── auth.module.ts                         # + LogoutService
│   ├── auth.schemas.ts                        # + LogoutRequestSchema, .spec.ts
│   ├── logout.service.ts
│   └── sessions/sessions.repository.ts        # + endByToken
└── common/security-events/security-event.logger.ts   # + loggedOut
apps/api/test/
├── support/accounts.ts                        # + logOut
├── auth/logout.int-spec.ts
├── auth/public-operations.int-spec.ts         # + one line in the list
└── auth/security-events-log-level.int-spec.ts # + logging out
README.md
```

## Changes to the old code

1. **No lock on the session and no `revoked_reason`**, as TASK-012 decided.
2. **No event without a session** (spec, "Where this comes from").
3. **`LogoutService` instead of `SessionsService`**, next to `RefreshService`: one class for each thing a user does.
4. **The event is called `auth.logout.succeeded`** instead of `auth.logout`, like the events that are on `main`.

## Open at the same time

**TASK-028** (hold several seats) changes `booking` and `seats`. Both add to `openapi.yaml`, `docs/tasks.md` and the status line of the README, which a rebase solves.

## Risks

- **An app that only calls this operation and keeps its access token** stays logged in for up to 15 minutes. The contract says that a client forgets it.
- **Someone calls the operation very often**: each call costs one read, and a write only for a real session. Rate limits arrive in Phase 2, and nothing is deployed before Phase 8.
