# Implementation Plan: US-20 Log out on all devices at once

**Branch**: `feature/020` | **Date**: 2026-12-31 | **Spec**: [spec.md](spec.md)

## Summary

`POST /auth/logout-all` sets `revoked_at` of every open session of the account that the access token names, in one `UPDATE`. Every refresh reads this column already (TASK-012), so nothing else has to change. The answer is always 204.

[ADR 0004](../../docs/adr/0004-authentication-tokens-and-password-hashing.md) decides how a session ends. The spec commit adds one sentence to it: an operation that ends all sessions of an account writes one event for all of them.

## Technical Context

**Language/Version**: TypeScript 6.0 on Node.js 26

**Primary Dependencies**: NestJS 12.6, Prisma 7.10. Nothing new.

**Storage**: PostgreSQL 18. No migration: `sessions` has an index on the account already.

**Testing**: Jest 30, Supertest 7, Testcontainers 12

**Constraints**: 4 seconds for a transaction (TASK-021); no rate limit before Phase 2 (Complexity Tracking).

**Scale/Scope**: about 9 files and 280 added lines, about 25 of them for the contract, 45 for code and 210 for tests. That is inside the size guide.

## Constitution Check

| Principle                           | Result | Why                                                                                                                                                       |
| ----------------------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I. Spec first                       | ✅     | No code before gate 1. "What was checked" used a throwaway database and no project code.                                                                  |
| II. Contract-first                  | ✅     | The operation goes into the shared contract first.                                                                                                        |
| III. Every AC is tested             | ✅     | See "Tests". The requests at the same moment run against a real Postgres.                                                                                 |
| IV. Correctness before performance  | ✅     | One conditional update in Postgres decides which request ends a session.                                                                                  |
| V. Evolve in stages                 | ✅     | Postgres only, nothing new.                                                                                                                               |
| VI, VII. State machines, messaging  | –      | None in this story. A session has no status column (plan of TASK-012).                                                                                    |
| VIII. Observability is part of done | ⚠️     | One security event, and every call has its request line, both with the correlation ID. No traces or metrics yet: see Complexity Tracking.                 |
| IX. Simplicity                      | ✅     | One operation, one statement, no new class.                                                                                                               |
| Security                            | ⚠️     | The account comes from the verified token, and there is no input to check. No `Idempotency-Key`: this is no booking or payment. No rate limit: see below. |

### Complexity Tracking

| Deviation                                                                          | Why                                                                                                                 | Simpler alternative rejected because                                                                  |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| SEC-API-001: no rate limit                                                         | Limits arrive with Redis in Phase 2. The call needs a valid access token and touches only the caller's own sessions | A limit in memory would need a technology that is not in the tech stack, and Phase 2 would replace it |
| Principle VIII: no traces or metrics, only structured logs with the correlation ID | The roadmap brings OpenTelemetry, Prometheus and Grafana in Phase 7, as in the stories before it                    | Adding them now would bring in technology ahead of its phase (Principle V)                            |

## Design

### From an access token to ended sessions

1. The guard checks the access token. The operation has no `@Public()` and no `@Roles()`: it is open to every role.
2. `LogoutService.logOutEverywhere` gets the account and the session from `@CurrentUser()` and calls `SessionsRepository.endAllOf(userId)`: one `UPDATE` of the sessions of this account whose `revoked_at` is empty and whose 7 days are not over. It returns how many there were.
3. If there was at least one, the service writes the security event after the commit. The controller answers 204 either way.

- **The request has no body**, and none is read. That is why nothing in it can name another account.
- **The update asks for `READ COMMITTED` itself**, with the constant that refreshing and logging out use. On a database that defaults to `REPEATABLE READ`, those who come second would get an error of Postgres, and so a 500.
- **The write names the account** in `updated_by` ([DB-WRITE-001](../../docs/coding-standards.md#db-write-001-every-write-names-its-user)).
- **TASK-019 can call `endAllOf` too.** It then needs the admin as the one who wrote, and the transaction of its own change. That story adds both; here nobody would use them.

### At the same moment

- **Refreshing**: neither waits for the other. The refresh returns a new token of a session that has ended, and that token is refused at its first use, as for logging out on one device (plan of TASK-041).
- **Logging in**: a session that is not committed yet is not seen by the update and goes on. That is the login which counts as after (spec, "Edge Cases").
- **Logging out everywhere twice**: the second request waits for the first, looks at the condition again and finds nothing to end.

### The security event

`auth.logout_all.succeeded`, with `outcome: success`, `userId`, `sessionId` of the session that asked, and `sessionCount`. The count is a number, so the type of the event fields allows numbers from now on.

### Rejected

- **A refresh token in the body, as for logging out on one device**: it works too. But the operation acts on the account and not on a session, and a used refresh token, which a thief may have, would be enough to log the user out everywhere.
- **Refusing an access token whose session has ended**: closes a small gap (spec, "Edge Cases"). But it needs an error of its own for a request whose only wish is fulfilled already.
- **Locking the sessions in the order of their IDs before the update**, as for seats. Two requests of one account could in theory lock its sessions in a different order. Postgres would then end one of them, the other one ends all sessions, and nobody loses anything. For seats, the same would cost a customer the order.
- **`DELETE /auth/sessions`**: tidy, but there is no operation that shows sessions, and next to `POST /auth/logout` it would be harder to find.

## Contract

[contracts/openapi.yaml](contracts/openapi.yaml) is the shared file with `POST /auth/logout-all`. No schema is new, and no operation that exists changes, except that the description of `POST /auth/logout` points to the new one.

The contract check has no login yet, so it reaches the 401. TASK-013 brings the login, and with it the 204.

## What was checked

With SQL in a throwaway Postgres 18 with the migrations of `main`, no project code. The database defaulted to `REPEATABLE READ`.

| Question                                                                  | Result                                                     |
| ------------------------------------------------------------------------- | ---------------------------------------------------------- |
| 10 requests for an account with 5 sessions, all waiting for the same rows | 3 of 3 rounds: 1 ends all 5, 9 find nothing to end         |
| The same without asking for `READ COMMITTED`                              | 1 ends all 5, **9 fail with `could not serialize access`** |
| The same without forcing them to wait, 50 sessions                        | 20 of 20 rounds: every session ended once, no error        |
| A refresh is storing its new token                                        | The update does not wait for it, and the session has ended |
| A login is not committed yet                                              | Its session goes on, the others have ended                 |
| An account with 10,000 sessions                                           | 0.3 seconds, far below the 4 seconds of a transaction      |
| Sessions of another account                                               | All still open                                             |

**Not checked before the approval**: the same through HTTP and Prisma. The tests of AC-20.5 show it.

## Tests

In the new file `test/auth/logout-all.int-spec.ts`, on a database that defaults to `REPEATABLE READ`, unless another file is named.

| AC      | What the test does                                                                                                                                                                                                                                                                                                                                                                                     |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| AC-20.1 | Three logins, one of them refreshed. Logging out everywhere with one access token: 204 with an empty body. The newest refresh token of each session gets 401 `INVALID_REFRESH_TOKEN`. All stored sessions have an end and name their user. A new login refreshes                                                                                                                                       |
| AC-20.2 | Another account is logged in. The request has the ID of that account in the address and in the body: 204, and the other account still refreshes                                                                                                                                                                                                                                                        |
| AC-20.3 | The same access token again, and an account whose only open session is over after 7 days: 204, and the rows of all sessions are as before                                                                                                                                                                                                                                                              |
| AC-20.4 | No token, a broken one, and a refresh token in the body without an access token: 401 `UNAUTHORIZED`, and the session still refreshes                                                                                                                                                                                                                                                                   |
| AC-20.5 | 10 requests at the same moment: all 204, and each session has ended once. A refresh that has read its session and waits: logging out everywhere gets 204 in the meantime, the refresh gets 200, and its new token gets 401                                                                                                                                                                             |
| AC-20.6 | One event with exactly the fields above, and the 10 requests write one together. The requests of AC-20.3 and AC-20.4 write none, and neither does a commit that the database refuses: that is a 500, and all sessions still refresh. The last test searches the log of the file for every token. In `test/auth/security-events-log-level.int-spec.ts`: at `LOG_LEVEL=fatal` the event is still written |

- **The tests of the same moment do not depend on luck**: the test holds the rows until Postgres shows the waiting requests, with the helpers of TASK-012.
- **The end of the 7 days** is set in the database, so no clock has to be replaced.
- **That the operation is closed** is also checked by the test of AC-09.6, without a change.

## Project Structure

```text
packages/contracts/openapi.yaml                # + POST /auth/logout-all
apps/api/src/
├── auth/
│   ├── auth.controller.ts                     # + logOutEverywhere
│   ├── logout.service.ts                      # + logOutEverywhere
│   └── sessions/sessions.repository.ts        # + endAllOf
└── common/security-events/security-event.logger.ts   # + loggedOutEverywhere
apps/api/test/
├── support/accounts.ts                        # + logOutEverywhere
├── auth/logout-all.int-spec.ts
└── auth/security-events-log-level.int-spec.ts # + logging out everywhere
README.md
docs/adr/0004-…                                # with the spec
```

## Open at the same time

**TASK-029** (add a section) and **TASK-030** (see my orders) change `seats` and `booking`. All add to `openapi.yaml`, `docs/tasks.md` and the status line of the README, which a rebase solves.

## Risks

- **A user may think that a thief is locked out at once.** Access tokens go on for up to 15 minutes, and the password stays the same. The contract says the first; the web app of Phase 3 has to say it where the button is.
- **A login that is stored at the same moment stays open.** Someone who wants to be sure sends the request again.
