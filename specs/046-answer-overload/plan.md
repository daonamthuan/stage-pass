# Implementation Plan: US-46 Tell clients to try again when StagePass is overloaded

**Branch**: `feature/046` | **Date**: 2026-12-31 | **Spec**: [spec.md](spec.md)

## Summary

`toProblemException` turns every error into the answer of the API. It learns one more case: an error that says "no connection in time" becomes a `ServiceUnavailableException` with status 503 and `Retry-After: 2`. The global filter logs its cause as a warning. No operation, query or limit changes.

## Technical Context

**Language/Version**: TypeScript 6.0 on Node.js 26

**Primary Dependencies**: NestJS 12.6, Prisma 7.10 with `@prisma/adapter-pg`. Nothing new.

**Storage**: PostgreSQL 18. No migration.

**Testing**: Jest 30, Supertest 7, Testcontainers 12

**Target Platform**: Linux server in a container; Windows and Linux for development

**Project Type**: web service, one NestJS application in a monorepo

**Performance Goals**: none of its own. The 503 is sent after the same 2 seconds as the 500 today.

**Constraints**: 10 database connections, 2 seconds of waiting for one, 4 seconds for a transaction (TASK-021). All stay.

**Scale/Scope**: about 14 files and 250 added lines, about 60 of them code. That is inside the size guide.

## Constitution Check

| Principle                           | Result | Why                                                                                                                                                                                                                                                          |
| ----------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| I. Spec first                       | ✅     | No code before gate 1. "What was checked" used throwaway databases and scripts that are deleted.                                                                                                                                                             |
| II. Contract-first                  | ✅     | The new code and the header go into the shared contract first.                                                                                                                                                                                               |
| III. Every AC is tested             | ✅     | See "Tests". All connections of a real Postgres are kept busy.                                                                                                                                                                                               |
| IV. Correctness before performance  | ✅     | The 503 is sent only if the step that waited did not run. The lock and the transaction of the hold do not change.                                                                                                                                            |
| V. Evolve in stages                 | ✅     | Nothing new. Rate limits and the waiting room stay in Phase 2.                                                                                                                                                                                               |
| VI, VII. State machines, messaging  | –      | None in this story.                                                                                                                                                                                                                                          |
| VIII. Observability is part of done | ⚠️     | One warning for each refused request, with the correlation ID. No metric counts them before Phase 7: see Complexity Tracking.                                                                                                                                |
| IX. Simplicity                      | ✅     | One small function and one exception class. No retry, no queue, no setting.                                                                                                                                                                                  |
| Security                            | ✅     | The answer names no cause. The log line goes through the same serializer as every error (AC-06.6). Repeating a hold after a 503 needs no `Idempotency-Key`, because nothing was stored; the key itself arrives in Phase 2, as the design of Phase 1 records. |

### Complexity Tracking

| Deviation                                                                          | Why                                                                                                    | Simpler alternative rejected because                                       |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| Principle VIII: no traces or metrics, only structured logs with the correlation ID | The roadmap brings OpenTelemetry, Prometheus and Grafana in Phase 7, as in the stories before this one | Adding them now would bring in technology ahead of its phase (Principle V) |

## Design

### Which errors mean "no connection in time"

No error code says it, so the function `isConnectionTimeout(error)` in `src/database/` compares the text. It knows three:

| Error                                                          | Comes from | When                                                            |
| -------------------------------------------------------------- | ---------- | --------------------------------------------------------------- |
| `timeout exceeded when trying to connect`                      | `pg-pool`  | A query waited for one of the 10 connections                    |
| `Connection terminated due to connection timeout`              | `pg-pool`  | A query needed a new connection, and the database did not react |
| `P2028` with `Unable to start a transaction in the given time` | Prisma     | A transaction waited, for either reason                         |

- **`P2028` alone is not enough.** Prisma also uses it for a transaction that ran and then took too long. That one may have done something, so it stays a 500 (AC-46.5).
- **A frozen database gets the 503 too**, because Prisma reports a transaction that waits for it with the same text as one that waits for a busy pool.
- **The texts can change with an update of `pg-pool` or Prisma.** Then the 503 silently turns back into a 500. The integration tests cause all three real errors, so they fail on such an update.
- **There are two limits of 2 seconds**: `POOL_CONNECTION_TIMEOUT_MS`, and the default of Prisma for a transaction, which our code does not name so far. `PrismaService` now passes the constant to `transactionOptions.maxWait` as well, so that one number holds for both (FR-006).

### From the error to the answer

1. `toProblemException` asks `isConnectionTimeout` before it falls back to `InternalErrorException`, and returns a `ServiceUnavailableException`.
2. `ServiceUnavailableException` stands next to the others in `problem.exception.ts`: status 503, code `SERVICE_UNAVAILABLE`, its fixed text in `ERROR_MESSAGES`, no `detail`, and `Retry-After` in `headers`, with a constant of its own. The filter already sends the headers of every exception.
3. `ProblemDetailsFilter` logs the cause of this exception with `warn` and the text "No database connection in time". A 500, and any failure after a part of the answer was sent, stays an `error` as before.

`common/errors` imports one function from `database`. `database` imports nothing from `common`, so there is no cycle, and the texts of the driver stay next to the settings that cause them. ADR 0009 is about the modules that own tables, and does not speak against it.

NestJS has a `ServiceUnavailableException` too, whose answer has no `Retry-After`. The lint rule that forbids the others of NestJS gets this name as well.

### ADR 0005

It gets the new code: a request that found no connection in time becomes `503 SERVICE_UNAVAILABLE` with `Retry-After` and is logged as a warning. The readiness check stays the one exception to the format.

### Rejected

- **A longer wait**: customers wait longer, and a real rush still ends in errors.
- **429**: it says that this client asked too often. Here everyone together did.
- **Another `Retry-After` for each answer**, so that clients come back spread out: the owner chose one fixed value (spec, "Clarifications"). A client can add a random part itself.
- **Catching the error in each operation**: every new operation could forget it.
- **Trying again inside the API**: it would add load at the worst moment.
- **A wrapper or extension around Prisma that throws an error of our own**: hidden from whoever reads a query, and it would have to cover every kind of call.
- **503 also for a refused connection**: see "Out of Scope" in the spec.

## Contract

[contracts/openapi.yaml](contracts/openapi.yaml) is the shared file with three changed descriptions. Like the 500, the 503 is described once for all operations. If each operation listed it, the contract check would accept it from any of them (ADR 0001). No path and no schema changes.

## What was checked

With scripts against a throwaway Postgres 18, with the installed Prisma and `pg-pool`. The first two rows ran the real API and 100 requests for one seat.

| Question                                                             | Result                                                                                                  |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Another transaction holds the lock on the seat for about 2.9 seconds | 1 order, 9 times 409, **90 times 500**: 55 with the text of Prisma, 35 with the first one of `pg-pool`  |
| The CPU is busy, 7 rounds                                            | In 3 rounds, 9 to 39 answers were a 500, all with the text of Prisma. Always 1 order                    |
| All connections busy: a model query, a raw query, a list of queries  | `timeout exceeded when trying to connect` after 2.0 seconds, a plain `Error` without a code             |
| All connections busy: a transaction                                  | `P2028`, `Unable to start a transaction in the given time`                                              |
| The database is frozen, no open connection: a query, a transaction   | `Connection terminated due to connection timeout`; for the transaction, the same `P2028` as above       |
| A transaction that takes too long, ended by Postgres or by Prisma    | `P2010` with SQLSTATE `25P04`; `P2028` with another text                                                |
| The connection is refused                                            | `P1001` or `P2010` at once                                                                              |
| The database is frozen while the API still has an open connection    | `Query read timeout` after 5.0 seconds: the query had its turn, so it stays a 500                       |
| The database is frozen after 15 seconds without a request            | `Connection terminated due to connection timeout` after 2.0 seconds. "Check it yourself" uses this      |
| Both limits set to 10 seconds, with `maxWait` in the constructor     | The first two rows again: 0 times 500, and the lock held for 2.9 seconds gives 1 order and 99 times 409 |

**Not checked before the approval**: the answer itself. The tests show it.

## Tests

In the new file `test/overload.int-spec.ts`, on a real Postgres, unless another file is named. "Busy" means that the test locks one seat with a client of its own and sends 10 holds for it, until Postgres shows 10 waiting transactions, as in feature 026. Then no connection of the API is free.

| AC      | Test                                                                            | What it does                                                                                                                                                                                                                                                                                     |
| ------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| AC-46.1 | `test/overload.int-spec.ts`, `src/common/errors/problem-details.filter.spec.ts` | Busy: the list of events without a token, and a hold of another seat with one. Both read first, so an operation of the test covers a transaction that waits. Frozen: a query of an app without open connections. Each gets 503 with `Retry-After: 2` and no `detail`. Unit: status, code, header |
| AC-46.2 | `test/overload.int-spec.ts`                                                     | The hold that got the 503 is sent again once the lock is gone: 201, and one stored order for this customer                                                                                                                                                                                       |
| AC-46.3 | `test/overload.int-spec.ts`                                                     | 100 customers, and the test keeps the lock until the first 503 arrives: one 201, at least one 503, otherwise only 409, and one stored order (SC-001)                                                                                                                                             |
| AC-46.4 | `test/overload.int-spec.ts`, `src/common/errors/problem-details.filter.spec.ts` | The log of a request with the 503 has one line with the cause, at the level `warn`, and none at `error` (SC-002). Unit: `warn` is called once, `error` never                                                                                                                                     |
| AC-46.5 | `test/overload.int-spec.ts`, `src/database/connection-timeout.spec.ts`          | A transaction that takes too long, and a refused connection: 500 without `Retry-After`, logged as an error. Unit: the three texts, a `P2028` with another text, and values that are no error                                                                                                     |

- **The tests let go of the lock when the 503 that they wait for has arrived**, not after a fixed time. Postgres ends the 10 waiting transactions after 4 seconds, and that would be a 500. On a busy machine, a fixed time could pass this limit, and the test would fail by chance, like the one that led to this story.
- **About 2 seconds stay as a reserve**: the 503 comes 2 seconds after its request was sent, and the requests are sent right after the 10 are waiting.
- The test of AC-46.1 also checks that the 503 does not come before the 2 seconds are over (FR-006).
- AC-12.5 already shows that a refresh that got its connection and waited too long for a lock gets a 500. Its test does not change.

## Project Structure

Documents: `spec.md`, `plan.md`, `tasks.md` and `contracts/openapi.yaml`. No `research.md`, because "What was checked" and "Rejected" hold the research; no `data-model.md`, because no table changes; no `quickstart.md`, because "Check it yourself" in `tasks.md` is that guide.

```text
packages/contracts/openapi.yaml                 # three descriptions
apps/api/src/
├── common/errors/
│   ├── error-messages.ts                       # + serviceUnavailable
│   ├── problem.exception.ts                    # + ServiceUnavailableException
│   ├── problem-details.filter.ts               # warn for the 503, .spec.ts
│   └── to-problem-exception.ts                 # + the new case
└── database/
    ├── connection-timeout.ts                   # isConnectionTimeout, .spec.ts
    └── prisma.service.ts                       # maxWait from the constant
apps/api/test/overload.int-spec.ts
eslint.config.mjs, docs/coding-standards.md     # the name in no-restricted-imports
docs/adr/0005-problem-details-error-format.md
```

## Open at the same time

TASK-020 (accounts), TASK-029 (`seats`) and TASK-030 (`booking`) change other modules. They share files such as `openapi.yaml` and `docs/tasks.md`, which a rebase solves.

## Risks

- **The texts change with an update**: see "Design". The tests notice it.
- **An operation of a later story changes something and then asks for another connection.** Its 503 would say "nothing was changed" and be wrong. The review has to look for it: such steps belong into one transaction.
- **Many warnings in a rush**: one line for each refused request, as many as there are error lines today.
