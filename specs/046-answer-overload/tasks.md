# TASK-046: Tell clients to try again when StagePass is overloaded

**Input**: Design documents from `/specs/046-answer-overload/`

**Prerequisites**: spec.md, plan.md, contracts/openapi.yaml. On `main` already: TASK-006, TASK-028

**Tests**: Required. Every AC has at least one test whose name contains its code (constitution, Principle III).

**Gates**: no code before the owner has approved the spec (gate 1). Agents review the code before the owner does (gate 2). This task changes an answer of holding seats, so CodeRabbit reviews it too; ask the owner before posting `@coderabbitai review`. After gate 1, commit and push to `feature/046` without asking; never merge unless asked.

**Goal**: Tell a busy StagePass from a broken one, for customers and for operators.

**Done when**: Whoever has to wait too long is told to try again in 2 seconds, nothing was changed for them, and the log shows a warning instead of an error.

**Check it yourself**: set up and start the API as in the [README](../../README.md#get-started). There is no new migration. Leave the API alone for 15 seconds, so that it closes its connections. Then freeze the database:

```powershell
docker compose pause postgres
```

Ask for the events. After 2 seconds, the answer is `503` with `Retry-After: 2` and `"code":"SERVICE_UNAVAILABLE"`, and the terminal of the API shows one warning.

```powershell
curl.exe -i http://localhost:3000/events
```

Let the database go on, and ask again with the same line: 200.

```powershell
docker compose unpause postgres
```

- [ ] TASK-046 Answer 503 with `Retry-After` when no connection is free in time, in `apps/api/src/common/errors/` and `apps/api/src/database/`

  Contract first:
  - [x] `packages/contracts/openapi.yaml`: take over the three descriptions of [contracts/openapi.yaml](contracts/openapi.yaml)

  Tests:
  - [x] `apps/api/test/overload.int-spec.ts`: AC-46.1 to AC-46.5, SC-001 and SC-002, as the plan lists them
  - [x] `apps/api/src/database/connection-timeout.spec.ts`: AC-46.5, the three texts and what looks like them
  - [x] `apps/api/src/common/errors/problem-details.filter.spec.ts`: AC-46.1 and AC-46.4, the answer with its header, and a warning instead of an error

  Then build:
  - [x] `apps/api/src/database/connection-timeout.ts`: `isConnectionTimeout` (FR-001, FR-005; plan, "Which errors mean 'no connection in time'")
  - [x] `apps/api/src/database/prisma.service.ts`: one constant for both limits (FR-006)
  - [x] `apps/api/src/common/errors/problem.exception.ts` and `error-messages.ts`: `ServiceUnavailableException` (FR-002)
  - [x] `apps/api/src/common/errors/to-problem-exception.ts` and `problem-details.filter.ts`: the new case and its warning (FR-001, FR-004)
  - [x] `eslint.config.mjs` and its copy in `docs/coding-standards.md`: forbid the exception of NestJS with the same name

  Finish:
  - [x] Check that no operation changes something and then asks for another connection (FR-003)
  - [x] `docs/adr/0005-problem-details-error-format.md`: the new code (plan, "ADR 0005")
  - [x] `docs/tasks.md`: set TASK-046 to `done`
  - [x] Run the new and changed test files, `pnpm lint`, `pnpm format:check` and `pnpm typecheck` here, and leave the whole suite and the contract check to CI
  - [ ] Do "Check it yourself" by hand
