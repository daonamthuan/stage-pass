# Implementation Plan: US-06 Answer every error in one format

**Branch**: `feature/006` | **Date**: 2026-12-23 | **Spec**: [spec.md](spec.md)

## Summary

One global exception filter turns everything that is thrown into problem details ([ADR 0005](../../docs/adr/0005-problem-details-error-format.md)). JSON bodies are parsed after the logger instead of before it, so a refused body is logged like any other request. A small pipe checks input with Zod and reports invalid fields in the same format. The logger drops the data that database errors carry.

The code comes from `feature/002-impl` and is adapted where "Changes to the old code" says so. No table, no endpoint, no event.

## Technical Context

**Language/Version**: TypeScript 6.0 on Node.js 26

**Primary Dependencies**: NestJS 12.6, Zod 4, Pino 10 through `nestjs-pino`. New direct dependency: `express` 5, with `@types/express` for development. It is already installed through `@nestjs/platform-express`, at the same major, and is needed for its JSON parser.

**Storage**: none changed. One test file uses PostgreSQL 18 in Testcontainers.

**Testing**: Jest 30, Supertest 7, Testcontainers 12

**Constraints**: the filter must work the same in `main.ts` and in the test apps, so it is registered in `AppModule` and not in `main.ts`.

**Scale/Scope**: about 24 files and 800 added lines of code and tests, at the upper end of the size guide. About 100 of those lines are test helpers that move out of `correlation-id.int-spec.ts`.

## Constitution Check

| Principle                           | Result | Why                                                                                                                                             |
| ----------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| I. Spec first                       | ✅     | No code before gate 1.                                                                                                                          |
| II. Contract-first                  | ✅     | `Problem` and `FieldError` go into the shared contract first; the code uses the generated types.                                                |
| III. Every AC is tested             | ✅     | See "Tests". AC-06.6 runs against a real Postgres.                                                                                              |
| IV. Correctness before performance  | ✅     | Not affected.                                                                                                                                   |
| V. Evolve in stages                 | ✅     | No new technology. `express` is the HTTP layer NestJS already uses.                                                                             |
| VI, VII. State machines, messaging  | –      | None in this story.                                                                                                                             |
| VIII. Observability is part of done | ⚠️     | Every refused request has its correlation ID and one request line; every 500 logs its cause. No traces or metrics yet: see Complexity Tracking. |
| IX. Simplicity                      | ✅     | Only the five codes that something in this story raises. The codes for login, rights and single features wait for their stories.                |

### Complexity Tracking

| Deviation                                                                          | Why                                                                                                                 | Simpler alternative rejected because                                                                              |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Principle VIII: no traces or metrics, only structured logs with the correlation ID | The roadmap brings OpenTelemetry, Prometheus and Grafana in Phase 7. Features 001 and 002 record the same deviation | Adding them now would bring in technology ahead of its phase (Principle V). Phase 7 should count errors by `code` |

## Design

### From an exception to an answer

`ProblemDetailsFilter` (`common/errors/`) catches everything. Application code throws a `ProblemException`, with one subclass for each code, which already holds its status, title and code. Anything else is mapped:

| What is thrown                                                             | Answer                                              |
| -------------------------------------------------------------------------- | --------------------------------------------------- |
| `ProblemException`                                                         | as it says                                          |
| Framework exception whose `cause.type` is `entity.parse.failed`            | 400 `VALIDATION_FAILED`, one entry with `field: ''` |
| Framework exception with status 404                                        | 404 `NOT_FOUND`                                     |
| Framework exception with status 413                                        | 413 `PAYLOAD_TOO_LARGE`                             |
| Framework exception with any other 4xx status                              | the same status, `REQUEST_REJECTED`                 |
| Framework exception with a 5xx status, any other error, or any other value | 500 `INTERNAL_ERROR`, and the cause is logged       |

- The one entry for broken JSON says `must be a valid JSON object or list`, because the parser also refuses a bare value.
- Messages of the framework are never passed on. For a broken JSON body, the message quotes part of the body, which can be a password.
- `ValidationFailedException` takes a list that cannot be empty, so FR-003 holds by its type.
- `correlationId` is read from the response header that the logger set. If the logger never ran (`/%FF`), the filter calls `genReqId`, the function the logger uses.
- If the answer has already started, the filter only logs the cause and closes the connection. Ending the answer normally would make the part that was sent look complete.
- The log call always has its own text next to the error. Without one, Pino copies the error's message into `msg`, past the serializer described below.

### Bodies are parsed after the logger

NestJS registers its own body parser before every module middleware, also before `nestjs-pino`. A body refused there has no correlation ID and no request line. The app is therefore created with `bodyParser: false` (`APP_OPTIONS`, shared by `main.ts` and the test apps), and `BodyParsingModule` applies `express.json()` to every address. It runs after the logger because the module of `nestjs-pino` is global, and NestJS applies the middleware of global modules first. Its default limit is 100 KB. Only JSON is parsed; no operation accepts a form. The parser reads an empty JSON body as `{}`, but skips a request with neither `Content-Length` nor `Transfer-Encoding`, so a second middleware sets `{}` there.

Checked with a throwaway script on NestJS 12.6.3 and Express 5.3.0:

| Request                                     | Status | Correlation ID of the caller | Request lines |
| ------------------------------------------- | ------ | ---------------------------- | ------------- |
| Unknown address, or unsupported method      | 404    | yes                          | 1             |
| Broken JSON, also to an unknown address     | 400    | yes                          | 1             |
| Body of 102,401 bytes (102,400 is accepted) | 413    | yes                          | 1             |
| Unsupported character set or compression    | 415    | yes                          | 1             |
| Compressed body that cannot be unpacked     | 400    | yes                          | 1             |
| `/%FF`                                      | 400    | from the filter              | 0             |

Rejected: **generating the ID in the filter** gives the header but no request line. **`app.use()` in `main.ts`** works, but the test apps would not have it.

### Checking input

`ZodValidationPipe` (`common/validation/`) takes a Zod schema and returns the parsed value, or throws `ValidationFailedException`. The path of an issue becomes `field`, joined with dots. A field that a `.strict()` schema does not know becomes an entry of its own. When a field breaks several rules, only the first is reported (FR-003). An operation whose contract says `additionalProperties: false` declares its schema `.strict()`; without it, Zod drops unknown fields silently. TASK-007 is the first to use the pipe.

Rejected: `class-validator` (a second validation library next to Zod) and `nestjs-zod` (a dependency for about 40 lines).

### What a logged error keeps

Pino's serializer copies every property of an error. A probe against Postgres 18 with Prisma 7.10.1 shows the first three ways in which the data of a failed call gets into it; the fourth is in the source of Prisma and needs a model, which `main` does not have yet:

| Failure                                                                                        | Where the data is                |
| ---------------------------------------------------------------------------------------------- | -------------------------------- |
| A constraint refuses the row (`Failing row contains (…)`)                                      | only in `meta`                   |
| Postgres cannot convert a value, SQLSTATE class 22 (`invalid input syntax for type uuid: "…"`) | in the message, stack and `meta` |
| Prisma refuses the call before sending it (`PrismaClientValidationError` prints the arguments) | in the message and stack         |
| Prisma cannot read a stored value, code `P2023` (`Value '…' not found in enum`)                | in the message and stack         |

`serializeError` (`logging/`) therefore keeps only `type`, `message`, `stack` and `code`, which covers the first row. For the others it replaces the message with a fixed text that names the type of the database error and its SQLSTATE or `P2023`, and keeps only the stack frames. It looks at the error itself and at every `cause`, because Pino joins their messages into one. It reads the SQLSTATE from `meta.driverAdapterError.cause.originalCode`; Pino gives a serializer the original error as `raw`.

Rejected: dropping the message of every database error. The name of a violated constraint is what an operator needs most, and it is safe to log.

### Readiness check

`ReadinessController` sets the 503 on the response instead of throwing, so the filter never sees it and AC-01.7 holds unchanged.

## Contract

[contracts/openapi.yaml](contracts/openapi.yaml) adds the schemas `Problem` and `FieldError` and changes the description of the API. The two health operations stay as they are. A documented 500 would weaken the contract check, which fails on an undocumented status but accepts a documented one ([ADR 0001](../../docs/adr/0001-contract-check-with-schemathesis.md)).

No operation returns a `Problem` in this story, so the contract check cannot prove the format yet. The integration tests do. TASK-007 adds the first operation with error answers, and with it the shared `responses`.

## Tests

No operation of the API has a body or can be made to fail, so the test apps add a controller of their own next to `AppModule`. Everything else in them is the production code.

| AC               | Test                                                                               | What it does                                                                                                                                                                                         |
| ---------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-06.1          | `test/errors.int-spec.ts`                                                          | An unknown address, and `DELETE /health/live`                                                                                                                                                        |
| AC-06.2          | `test/errors.int-spec.ts`                                                          | Broken JSON that contains a password; the answer does not repeat it. A bare value                                                                                                                    |
| AC-06.3          | `test/errors.int-spec.ts`                                                          | 102,400 bytes pass and one more is refused; an unsupported character set and compression; a compressed body that cannot be unpacked; `/%FF`                                                          |
| AC-06.4          | `test/errors.int-spec.ts`, `src/common/validation/zod-validation.pipe.spec.ts`     | Several invalid fields, one unknown, one nested, one that breaks two rules; the operation is not called. A form instead of JSON. Unit: paths in lists, and a missing body                            |
| AC-06.5          | `test/errors.int-spec.ts`, `src/common/errors/problem-details.filter.spec.ts`      | An operation throws an error with a secret in its message; the answer has none of it, one log line has the stack. Unit: a thrown value that is no error, a framework 5xx, an answer that has started |
| AC-06.6          | `test/errors-database.int-spec.ts`, `src/logging/error-serializer.spec.ts`         | Real Postgres: a refused row and a value that cannot be converted; the log has the constraint's name and no value. Unit: Prisma's validation error, and each kind as a `cause`                       |
| AC-06.7          | `test/errors.int-spec.ts`                                                          | Every refusal of AC-06.1 to AC-06.3 with and without `X-Correlation-Id`: header, body and exactly one request line (`/%FF`: header and body only)                                                    |
| AC-01.7, AC-01.8 | `test/health.int-spec.ts`, `test/correlation-id*.int-spec.ts` (exist, feature 001) | Stay green with no change to what they expect                                                                                                                                                        |

- One helper checks the content type, the allowed fields and FR-003 for every error answer in the integration tests (SC-001).
- Edge cases are tested under the code of the AC they belong to, not under an FR number: feature 001 has tests named `FR-007` and `FR-008` already.
- `nestjs-pino` keeps the logger of the first app for the whole process, so a test file can start only one app. The `LOG_LEVEL=warn` case of AC-01.8 is the second app in its file and could not fail; it moves to a file of its own.

## Project Structure

```text
packages/contracts/openapi.yaml              # + Problem, FieldError
apps/api/package.json                        # + express, @types/express
apps/api/src/
├── main.ts                                  # APP_OPTIONS
├── app.module.ts                            # + BodyParsingModule, ProblemDetailsFilter as APP_FILTER
├── common/errors/
│   ├── problem.ts                           # generated types, content type
│   ├── problem.exception.ts                 # ProblemException and one subclass for each code
│   ├── to-problem-exception.ts              # the mapping above
│   └── problem-details.filter.ts            # + .spec.ts
├── common/http/
│   ├── app-options.ts                       # bodyParser: false
│   └── body-parsing.module.ts
├── common/validation/zod-validation.pipe.ts # + .spec.ts
├── health/health.controller.ts              # sets the 503 itself
└── logging/
    ├── error-serializer.ts                  # + .spec.ts
    └── logging.module.ts                    # uses the serializer
apps/api/test/
├── support/{app,database,log-capture,problem}.ts # start an app, read its log, check the format
├── errors.int-spec.ts
├── errors-database.int-spec.ts
├── correlation-id.int-spec.ts               # uses the helpers
├── correlation-id-log-level.int-spec.ts     # the LOG_LEVEL=warn case
└── health.int-spec.ts                       # APP_OPTIONS
eslint.config.mjs, docs/coding-standards.md  # app-options.ts joins main.ts in an existing exception
```

`common/` depends on no feature module. It uses `logging/` for the correlation ID.

## Changes to the old code

1. **A refused request without a field to name is `REQUEST_REJECTED`.** The old filter answered every other framework 400 with `VALIDATION_FAILED` and no `errors`, so a client could not rely on `errors` being there.
2. **Values that Postgres cannot convert are kept out of the log.** The old serializer covered only the other two rows of its table.
3. **One entry for each field.** The old pipe returned one for each broken rule, against ADR 0005.
4. **Left for their own stories**: the exceptions for login, rights, email and the last admin, the redacted log paths, and the test helpers for a migrated database.
5. **Left out**: removing the `X-Powered-By` header. No requirement asks for it, and it has nothing to do with errors.

ADR 0005 is updated in this spec commit with points 1 and 2 and with the order of logger and body parser.

## Risks

- **A new version of NestJS or Express changes how a parser error arrives** (`cause.type`). The integration tests send real broken bodies, so an upgrade that breaks this fails in CI.
- **A new version of Prisma moves the SQLSTATE or adds another place for the data.** `errors-database.int-spec.ts` checks the raw log text for the values, not a certain property.
