# Implementation Plan: US-12 Stay logged in

**Branch**: `feature/012` | **Date**: 2026-12-26 | **Spec**: [spec.md](spec.md)

## Summary

`POST /auth/refresh` exchanges a refresh token for a new access token and a new refresh token. One transaction marks the old token as used and stores the digest of the new one. The mark is set only if the token has none yet, so Postgres itself decides which of several requests wins. The next request with that token ends the session.

Two columns are new: when a token was used, and when a session was ended.

[ADR 0004](../../docs/adr/0004-authentication-tokens-and-password-hashing.md) already decides this. The spec commit adds to it how a session ends, because logging out (TASK-041), logging out everywhere (TASK-020) and disabling an account (TASK-019) have to do it the same way.

The code comes from `feature/002-impl` and is adapted where "Changes to the old code" says so.

## Technical Context

**Language/Version**: TypeScript 6.0 on Node.js 26

**Primary Dependencies**: NestJS 12.6, Prisma 7.10, Zod 4, `@nestjs/jwt` 12. Nothing new.

**Storage**: PostgreSQL 18. One migration: a column in `sessions` and one in `refresh_tokens`.

**Testing**: Jest 30, Supertest 7, Testcontainers 12

**Constraints**: no rate limit before Phase 2 (Complexity Tracking).

**Scale/Scope**: about 19 files and 620 added lines, about 70 of them for the contract, 150 for code and 400 for tests. That is inside the size guide of 30 files and 800 lines. Logging out would add about 300 lines and 4 criteria, so it is a task of its own (TASK-041).

## Constitution Check

| Principle                           | Result | Why                                                                                                                                                                                   |
| ----------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I. Spec first                       | ✅     | No code before gate 1. "What was checked" used a throwaway database and no project code.                                                                                              |
| II. Contract-first                  | ✅     | The operation goes into the shared contract first. The request schema and the answer are tied to the generated types.                                                                 |
| III. Every AC is tested             | ✅     | See "Tests". The requests at the same moment run against a real Postgres.                                                                                                             |
| IV. Correctness before performance  | ✅     | One statement in Postgres decides who may use a token, whichever instance of the API asks.                                                                                            |
| V. Evolve in stages                 | ✅     | Postgres only, nothing new.                                                                                                                                                           |
| VI, VII. State machines, messaging  | –      | None in this story. A session has no status column: whether it is open follows from two times.                                                                                        |
| VIII. Observability is part of done | ⚠️     | The end of a session by a second use has a security event, every refresh its request line, both with the correlation ID. No traces or metrics yet: see Complexity Tracking.           |
| IX. Simplicity                      | ✅     | Two columns, one service and one transaction. No lock on sessions and no stored reason for their end.                                                                                 |
| Security                            | ⚠️     | Tokens are random and stored only as digests, and all refusals look the same. No `Idempotency-Key`: this is no booking or payment. A public endpoint without a rate limit: see below. |

### Complexity Tracking

| Deviation                                                                          | Why                                                                                                                                                                              | Simpler alternative rejected because                                                                  |
| ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| SEC-API-001: a public endpoint without a rate limit                                | The rule asks for limits through Redis, which arrives in Phase 2, as for the login. A refresh token has 256 random bits, so nobody can guess one, and a wrong one costs one read | A limit in memory would need a technology that is not in the tech stack, and Phase 2 would replace it |
| Principle VIII: no traces or metrics, only structured logs with the correlation ID | The roadmap brings OpenTelemetry, Prometheus and Grafana in Phase 7, as in the stories before it                                                                                 | Adding them now would bring in technology ahead of its phase (Principle V)                            |

## Design

### From a refresh token to new tokens

1. `ZodValidationPipe` with `RefreshRequestSchema`: a strict object with a text of 1 to 128 characters. All error texts for it exist already.
2. `RefreshService` calls `SessionsRepository.refresh`, which does everything in one transaction:

   | Step | What happens                                                 | Otherwise                                                                         |
   | ---- | ------------------------------------------------------------ | --------------------------------------------------------------------------------- |
   | 1    | Find the token by its digest, with its session and account   | Refused                                                                           |
   | 2    | Is the session open: not ended, and its 7 days not over?     | Refused                                                                           |
   | 3    | Set `used_at` of the token, if it is empty                   | It was used before: set `revoked_at` of the session, if that is empty, and refuse |
   | 4    | Store the digest of a new refresh token for the same session | –                                                                                 |

3. After the commit, the service either signs an access token with the role from step 1 and returns both tokens with `Cache-Control: no-store`, or it refuses with `INVALID_REFRESH_TOKEN`. If this request is the one that ended the session, it writes the security event first.

- **Any text can be looked up.** Its digest is always 64 harmless characters, so a text that is no token finds nothing and takes the same path as an unknown one.
- **The repository returns the outcome and does not throw when it refuses.** An exception inside the transaction would undo step 3, and the session would stay open. A failure of the database does throw, and undoes everything (AC-12.5).
- **The token is signed after the commit**, as in a login. The transaction then waits for nothing but the database, and signing cannot fail for a reason that a retry would solve.
- **The 401 has no `WWW-Authenticate` header**, like the refused login: it would tell clients to send an access token, and that is not what is missing here.

### How exactly one request wins

Step 3 is one `UPDATE` with `used_at IS NULL` in its condition. The first request locks the row of the token. The others wait for its commit, look at the condition again, and find nothing to change. If the first one fails, the next one wins instead.

- **The transaction asks for `READ COMMITTED` itself**, like changing a role. With `REPEATABLE READ`, which an operator could set as the default, the losers get an error from Postgres: they would answer 500, and the session would stay open. The tests run on a database with that default.
- **One event for each session.** `revoked_at` is set only if it is empty, so of many requests exactly one ends the session and writes the event (AC-12.7).
- **Waiting is limited.** Postgres ends a transaction after 4 seconds (TASK-021). The caller gets a 500, and the token still works.
- **Sessions don't wait for each other.** Only requests with the same refresh token do.

Rejected:

- **Reading `used_at` and then writing it without the condition**: all 10 requests succeed (see "What was checked").
- **A lock on the session**, as in the old code. It changes no result. `revoked_at` never becomes empty again and every refresh reads it, so a refresh that runs while the session ends gets a refresh token that is refused at its first use, exactly as if it had come a moment earlier.
- **A few seconds in which a second use is forgiven.** ADR 0004 decides against it: a thief would have the same seconds.

### Columns

```prisma
model Session {
  revokedAt DateTime? @map("revoked_at") @db.Timestamptz
}

model RefreshToken {
  usedAt DateTime? @map("used_at") @db.Timestamptz
}
```

Both are empty for the rows that exist, so open sessions stay open and their tokens still work. The migration gets a timestamp that is newer than every migration on `main` at that moment.

**The reason why a session ended is not stored.** Nothing reads it, and the security event says it.

### What later stories use

- **To end a session**, set `revoked_at` where it is empty, for one session or for all sessions of an account. Nothing else is needed: no refresh token of it works afterwards. TASK-041, TASK-020 and TASK-019 need no migration for this.
- **To refuse an account**, TASK-019 can look at it in step 2, where the stored account is at hand.

### The security event

`auth.refresh.reuse_detected`, with `outcome: failure`, `userId` and `sessionId`, through the `SecurityEventLogger` of TASK-008, which no log level silences.

## Contract

[contracts/openapi.yaml](contracts/openapi.yaml) is the shared file with these changes:

- **New**: `POST /auth/refresh` and the schema `RefreshRequest`. The answer is the `TokenPair` of the login.
- **Only descriptions**: `TokenPair` and `bearerAuth` spoke of the login only, and so did the sentence of `PUT /users/{userId}/role` that says when a new role counts.

The contract check has no refresh token that works, so it reaches the 400 and the 401. The 200 comes from the same function as that of the login, which the check does reach, and the integration tests compare its fields. TASK-013, which lets the contract check log in, can add a refresh.

## What was checked

With SQL in a throwaway Postgres 18, no project code. In the first three rows, another transaction held the row of the token until all 10 requests were waiting for it.

| Question                                               | Result                                                                              |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| 10 requests with one token, as designed                | 5 of 5 rounds: 1 succeeds, 9 are refused, exactly 1 of them ends the session        |
| The same without `used_at IS NULL`                     | **All 10 succeed**, and the session stays open                                      |
| The same with `REPEATABLE READ`                        | 1 succeeds, 9 fail with `could not serialize access`, and the session stays open    |
| An old token is used while the newest one is refreshed | The refresh succeeds and the session ends. The refresh token it returned is refused |
| Someone else ends the session during a refresh         | The same                                                                            |
| A refresh waits longer than 4 seconds                  | Postgres ends it, nothing has changed, and the same token works afterwards          |

Open until the code was written: whether Prisma puts the condition into the same statement as the write. It does. The test of the 10 requests was written first and failed without the condition, with 10 successes. With it, the test passed 15 times in a row.

## Tests

| AC      | Test                                                                               | What it does                                                                                                                                                                                                                                                                                                                             |
| ------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-12.1 | `test/auth/refresh.int-spec.ts`, `test/auth/public-operations.int-spec.ts`         | Refresh twice in a row: 200 with exactly the five fields, both times, and the claims name the same account and session. The new access token opens the own account. The account becomes an organizer after the login: the new token opens an operation for organizers, the old one does not. The operation joins the list of public ones |
| AC-12.2 | `test/auth/refresh.int-spec.ts`                                                    | Two refreshes leave the stored end where it was, 7 days after the login, and return it. A session with a minute left still refreshes. One whose time has passed gets 401, and nothing is written (SC-002)                                                                                                                                |
| AC-12.3 | `test/auth/refresh.int-spec.ts`                                                    | The old token again: 401, the session has ended, and the newest token gets 401. Another session of the same account still refreshes. 10 requests at the same moment: one 200, nine 401, the session has ended, and the new token gets 401 (SC-003)                                                                                       |
| AC-12.4 | `test/auth/refresh.int-spec.ts`, `src/auth/auth.schemas.spec.ts`                   | No token, an unknown one, a used one, the newest one of an ended session, one after 7 days, and one of a deleted account: the same 401 without the correlation ID. Each kind of invalid body: 400 with the fields, and no value is repeated. Unit: the exact limits                                                                      |
| AC-12.5 | `test/auth/refresh.int-spec.ts`, `test/database/stalled-database.int-spec.ts`      | The database refuses the new token at the commit, or a lock stops it for longer than 4 seconds: 500, and the same token then works. Both fail after the old token is marked as used, so they would notice if the two writes were not one transaction                                                                                     |
| AC-12.6 | `test/auth/refresh.int-spec.ts`                                                    | The stored digests are the SHA-256 of both tokens, and no column of either table holds a token; `Cache-Control: no-store`. The last test of the file searches its whole log for every token, password and email address, and all refused answers for every token (SC-004)                                                                |
| AC-12.7 | `test/auth/refresh.int-spec.ts`, `test/auth/security-events-log-level.int-spec.ts` | A second use writes one event with exactly the fields above, and the 10 requests write one together. A successful refresh, every other 401, a 400, a third use, and a second use whose commit fails write none. At `LOG_LEVEL=fatal` the event is still written, with its correlation ID                                                 |

- **The test of the 10 requests does not depend on luck.** As in the tests of TASK-010, it holds the row until Postgres shows 10 waiting transactions, and then lets go. Without the condition, all 10 then succeed every time. It is written before the code and must fail first. The API has exactly 10 connections, so more requests would wait for a connection instead of the row.
- **Several instances of the API** need no test of their own. Each request uses its own connection, and Postgres cannot tell to which instance it belongs.
- **The list of public operations.** The review of TASK-009 warned that a public operation which answers `UNAUTHORIZED` to an empty call would look closed. This one answers `VALIDATION_FAILED` to an empty call and has its own code for a refused token, so the check sees it as open and needs only the new line.
- The time of a session is changed in the database, so no clock has to be replaced.
- Waiting for blocked transactions and refusing a commit move from the tests of TASK-010 to `test/support/`, because both files need them now.

## Project Structure

```text
packages/contracts/openapi.yaml                # + POST /auth/refresh
apps/api/prisma/
├── schema.prisma                              # + revoked_at, used_at
└── migrations/<timestamp>_refresh/
apps/api/src/
├── auth/
│   ├── auth.controller.ts                     # + refresh
│   ├── auth.module.ts                         # + RefreshService
│   ├── auth.schemas.ts                        # + RefreshRequestSchema, .spec.ts
│   ├── refresh.service.ts
│   ├── login.service.ts                       # its text from ERROR_MESSAGES
│   └── sessions/sessions.repository.ts        # + refresh
├── common/errors/error-messages.ts            # the fixed texts of all errors
├── common/errors/problem.exception.ts         # its texts from ERROR_MESSAGES
├── common/security-events/security-event.logger.ts   # + refreshTokenReused
└── users/users.repository.ts                  # its texts from ERROR_MESSAGES
apps/api/test/
├── support/accounts.ts                        # + refresh
├── support/locks.ts                           # from change-role.int-spec.ts
├── support/refused-commits.ts                 # from change-role.int-spec.ts
├── auth/refresh.int-spec.ts
├── auth/public-operations.int-spec.ts         # + one line in the list
├── auth/security-events-log-level.int-spec.ts # + a second use
├── database/stalled-database.int-spec.ts      # + a refresh
└── users/change-role.int-spec.ts              # uses both
README.md
docs/adr/0004-…                                # with the spec
docs/adr/0005-…                                # + where the fixed texts are
```

## Changes to the old code

1. **No lock on the session and no SQL by hand**: see "How exactly one request wins".
2. **No `revoked_reason`**: see "Columns".
3. **No check of the form of a token** before the look-up: see "From a refresh token to new tokens".
4. **`RefreshService` instead of `SessionsService`**, next to `LoginService` and `RegistrationService`: one class for each thing a user does.
5. **The 10 requests at the same moment**: the old test sent them at once and hoped that they met. The new one makes sure of it.
6. **The transaction asks for its isolation level**, which the old code left to the database.
7. **Left for TASK-041**: `POST /auth/logout`, its event, and a refresh and a logout at the same moment.

## When the code started

The code waited until daonamthuan/stage-pass#38 (TASK-040) was merged on 2026-12-26, because it changed how errors are thrown. It ended up without a list of errors, so the refusal is `new UnauthorizedException(ERROR_MESSAGES.invalidRefreshToken, 'INVALID_REFRESH_TOKEN')` in `refresh.service.ts`. The owner asked at the review for the fixed texts of all errors in one variable, `ERROR_MESSAGES` in `error-messages.ts`. No text and no answer changed.

TASK-024, TASK-025 and TASK-039 were merged before it as well:

- The migration here is newer than the one of TASK-024.
- The test of the role uses `POST /events` of TASK-025, which is only for organizers, instead of an operation made for the test.
- Three places in `sessions.repository.ts` have a comment, as TASK-039 asks for code that is easy to misread and does harm then: the isolation level, the condition of the update, and the refusal that is returned instead of thrown.

## Risks

- **An app that refreshes twice at once logs its user out.** Two tabs or a retry library are enough. The contract says so in the description of the operation, and the design of Phase 3 has to solve it for the web app, for example with one lock over all tabs. This is the price of the strict rule.
- **The connection breaks exactly while the exchange is committed, or the API stops right after it.** The token is used up although the user has no new one, and the next try ends the session; the spec lists this edge case. The user logs in again and loses nothing else.
- **The table of refresh tokens grows** by one row for each refresh, about 700 for a session that is refreshed every 15 minutes for 7 days. Each look-up uses the unique index, so this costs only space until Phase 2 deletes old sessions.
- **The secret for access tokens leaks**: as described for TASK-008. Refresh tokens don't depend on it.
