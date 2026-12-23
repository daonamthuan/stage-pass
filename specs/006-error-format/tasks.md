# TASK-006: Answer every error in one format

**Input**: Design documents from `/specs/006-error-format/`

**Prerequisites**: spec.md, plan.md, contracts/openapi.yaml

**Tests**: Required. Every AC has at least one test whose name contains its code (constitution, Principle III).

**Gates**: no code before the owner has approved the spec in the pull request (gate 1). Agents review the code before the owner does (gate 2). After gate 1, commit and push to `feature/006` without asking; never merge unless asked.

**Goal**: Give every later story one way to answer an error, before the first one needs it.

**Done when**: Whatever goes wrong with a request, the answer has the same format, a stable code and the correlation ID that finds the request in the log.

**Check it yourself**: start the API as in the [README](../../README.md#get-started), then run each line. The first answers 404 with `"code":"NOT_FOUND"`, the second 400 with `"code":"VALIDATION_FAILED"`. Both have the content type `application/problem+json` and carry `demo-123` in the header and in the body, and the API's terminal shows one line with `demo-123` for each.

```powershell
curl.exe -i -H "X-Correlation-Id: demo-123" http://localhost:3000/nowhere
```

```powershell
curl.exe -i -H "X-Correlation-Id: demo-123" -H "Content-Type: application/json" --data "{" http://localhost:3000/nowhere
```

- [ ] TASK-006 Answer every error in one format, in `apps/api/src/common/`

  Contract first:
  - [x] `packages/contracts/openapi.yaml`: take over [contracts/openapi.yaml](contracts/openapi.yaml), which adds `Problem` and `FieldError`; then generate and build the types

  Tests (take them from `feature/002-impl` where they exist, and replace the old codes):
  - [x] `apps/api/test/support/app.ts`, `log-capture.ts`, `database.ts`: move the helpers out of the existing tests; `app.ts` also accepts controllers that exist only in a test
  - [x] `apps/api/test/support/problem.ts`: the one check of the format that every error answer goes through (SC-001, FR-001, FR-003)
  - [x] `apps/api/test/errors.int-spec.ts`: AC-06.1 to AC-06.5 and AC-06.7, with the edge cases that the plan lists under "Tests"
  - [x] `apps/api/test/errors-database.int-spec.ts`: AC-06.6 against a real Postgres
  - [x] `apps/api/src/common/errors/problem-details.filter.spec.ts`: AC-06.5 for a thrown value that is no error, a framework 5xx and an answer that has started
  - [x] `apps/api/src/common/validation/zod-validation.pipe.spec.ts`: AC-06.4 for paths in lists, a field that breaks two rules and a missing body
  - [x] `apps/api/src/logging/error-serializer.spec.ts`: AC-06.6 for each row of the table in the plan, also as a `cause`
  - [x] `apps/api/test/correlation-id.int-spec.ts`, `correlation-id-log-level.int-spec.ts`, `health.int-spec.ts`: use the helpers and the shared app options; what they expect does not change

  Then build:
  - [x] `apps/api/package.json`: add `express` and `@types/express` at the major of `@nestjs/platform-express`
  - [x] `apps/api/src/common/errors/`: `problem.ts`, `problem.exception.ts`, `to-problem-exception.ts` and `problem-details.filter.ts` (plan, "From an exception to an answer")
  - [x] `apps/api/src/common/http/`: `app-options.ts` and `body-parsing.module.ts`; use the options in `apps/api/src/main.ts` (plan, "Bodies are parsed after the logger")
  - [x] `apps/api/src/app.module.ts`: import `BodyParsingModule` after `LoggingModule`, and register the filter as `APP_FILTER`
  - [x] `apps/api/src/common/validation/zod-validation.pipe.ts` (plan, "Checking input")
  - [x] `apps/api/src/logging/error-serializer.ts`, used in `logging.module.ts` (plan, "What a logged error keeps")
  - [x] `apps/api/src/health/health.controller.ts`: set the 503 on the response instead of throwing (AC-01.7)
  - [x] `eslint.config.mjs` and its copy in `docs/coding-standards.md`: add `app-options.ts` to the exception that `main.ts` has

  Finish:
  - [x] `docs/tasks.md`: set TASK-006 to `done`
  - [x] Run `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, and `pnpm contract:check` against the running API
  - [ ] Do "Check it yourself" by hand
