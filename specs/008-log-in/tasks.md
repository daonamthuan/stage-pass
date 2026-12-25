# TASK-008: Log in

**Input**: Design documents from `/specs/008-log-in/`

**Prerequisites**: spec.md, plan.md, contracts/openapi.yaml. On `main` already: TASK-007 and TASK-021

**Tests**: Required. Every AC has at least one test whose name contains its code (constitution, Principle III).

**Gates**: no code before the owner has approved the spec (gate 1). Agents review the code before the owner does (gate 2). This task touches authentication, so CodeRabbit reviews it too. After gate 1, commit and push to `feature/008` without asking; never merge unless asked.

**Goal**: Let users prove who they are, before anything can be done in their name.

**Done when**: A registered user gets tokens for their email address and password, everyone else gets an answer that tells them nothing, and every attempt can be found in the log.

**Check it yourself**: set up and start the API as in the [README](../../README.md#get-started), which now also asks for a secret, and register `ana@example.com` as it shows. Then run these lines. The first answers 200 with two tokens and two times, the second 401 with `"code":"INVALID_CREDENTIALS"`. The terminal of the API shows `auth.login.succeeded` for the first and `auth.login.failed` for the second.

```powershell
'{"email":" Ana@Example.com","password":"correct-horse-1"}' | curl.exe -i -H "Content-Type: application/json" --data "@-" http://localhost:3000/auth/login
```

```powershell
'{"email":"ana@example.com","password":"wrong-horse-1"}' | curl.exe -i -H "Content-Type: application/json" --data "@-" http://localhost:3000/auth/login
```

- [ ] TASK-008 Log in, in `apps/api/src/auth/`

  Contract first:
  - [ ] `packages/contracts/openapi.yaml`: take over [contracts/openapi.yaml](contracts/openapi.yaml), which adds `POST /auth/login`; then generate and build the types

  Tests (take them from `feature/002-impl` where they exist, and replace the old codes):
  - [ ] `apps/api/test/support/app.ts`: set a `JWT_ACCESS_SECRET` that only tests use
  - [ ] `apps/api/test/auth/login.int-spec.ts`: AC-08.1 to AC-08.6, as the plan lists them under "Tests"
  - [ ] `apps/api/test/auth/security-events-log-level.int-spec.ts`: AC-08.6 at `LOG_LEVEL=fatal`
  - [ ] `apps/api/src/auth/tokens/access-token.service.spec.ts`: AC-08.1 for the claims and the 15 minutes
  - [ ] `apps/api/src/auth/auth.schemas.spec.ts`: AC-08.3 at the exact limits of the contract
  - [ ] `apps/api/src/logging/redacted-paths.spec.ts`: AC-08.5 for the hidden fields, at both levels
  - [ ] `apps/api/src/config/env.schema.spec.ts`: AC-08.7, also for the placeholder of `.env.example`

  Then build:
  - [ ] `apps/api/package.json`: add `@nestjs/jwt`
  - [ ] `apps/api/src/config/env.schema.ts` and `apps/api/.env.example`: `JWT_ACCESS_SECRET` (FR-008; plan, "Configuration")
  - [ ] `apps/api/prisma/schema.prisma` and the migration `sessions` (plan, "Tables `sessions` and `refresh_tokens`")
  - [ ] `apps/api/src/logging/redacted-paths.ts`: the two tokens (FR-005)
  - [ ] `apps/api/src/common/errors/problem.exception.ts`: `InvalidCredentialsException` (FR-009)
  - [ ] `apps/api/src/common/security-events/`: `security-event.logger.ts` and `security-events.module.ts` (FR-007; plan, "Security events")
  - [ ] `apps/api/src/users/users.repository.ts`: `findByEmail` (FR-002)
  - [ ] `apps/api/src/auth/password-hasher.ts`: `verify`, also without a hash (FR-002, FR-004)
  - [ ] `apps/api/src/auth/sessions/`: `refresh-token.ts` and `sessions.repository.ts` (FR-003, FR-006)
  - [ ] `apps/api/src/auth/tokens/access-token.service.ts`: sign (FR-001; plan, "Tokens")
  - [ ] `apps/api/src/auth/`: `auth.schemas.ts`, `login.service.ts`, `auth.controller.ts` and `auth.module.ts` (FR-001, FR-004)
  - [ ] `.github/workflows/ci.yml` and `tests/repo/contract.check.ts`: a secret for the API that they start

  Finish:
  - [ ] `README.md` and `specs/001-monorepo-foundation/quickstart.md`: the secret, also for those who have an `apps/api/.env` already, and how to log in (SC-001)
  - [ ] `docs/tasks.md`: set TASK-008 to `done`
  - [ ] Run `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, and `pnpm contract:check` against the running API
  - [ ] Do "Check it yourself" by hand
