# TASK-007: Register an account

**Input**: Design documents from `/specs/007-register-account/`

**Prerequisites**: spec.md, plan.md, contracts/openapi.yaml

**Tests**: Required. Every AC has at least one test whose name contains its code (constitution, Principle III).

**Gates**: no code before the owner has approved the spec (gate 1). Agents review the code before the owner does (gate 2). This task touches authentication, so CodeRabbit reviews it too. After gate 1, commit and push to `feature/007` without asking; never merge unless asked.

**Goal**: Give StagePass its first users, before anything can be booked.

**Done when**: A visitor can create an account with an email address and a password, the same address never gets a second one, and nobody can read the password back.

**Check it yourself**: set up and start the API as in the [README](../../README.md#get-started), then run this line twice. The first time, the answer is 201 with an ID, `ana@example.com` and the role `customer`. The second time, it is 409 with `"code":"EMAIL_ALREADY_REGISTERED"`.

```powershell
'{"email":" Ana@Example.com","password":"correct-horse-1"}' | curl.exe -i -H "Content-Type: application/json" --data "@-" http://localhost:3000/auth/register
```

- [ ] TASK-007 Register an account, in `apps/api/src/auth/` and `apps/api/src/users/`

  Contract first:
  - [x] `packages/contracts/openapi.yaml`: take over [contracts/openapi.yaml](contracts/openapi.yaml), which adds `POST /auth/register` and the shared error answers; then generate and build the types

  Tests (take them from `feature/002-impl` where they exist, and replace the old codes):
  - [x] `apps/api/test/support/database.ts`: `startDatabase()`, a Postgres container with the migrations applied
  - [x] `apps/api/test/auth/register.int-spec.ts`: AC-07.1 to AC-07.7, as the plan lists them under "Tests"
  - [x] `apps/api/src/auth/auth.schemas.spec.ts`: AC-07.3 at the exact limits of the contract, and the edge cases about spaces, counting and unusual addresses
  - [x] `apps/api/src/auth/password-hasher.spec.ts`: AC-07.5 for the parameters of SEC-DATA-001 and the salt
  - [x] `apps/api/src/logging/redacted-paths.spec.ts`: AC-07.5 for the hidden fields, at both levels

  Then build:
  - [x] `apps/api/package.json` and `pnpm-workspace.yaml`: add `argon2`, with its install script denied
  - [x] `apps/api/prisma/schema.prisma` and the first migration, `users` (plan, "Table `users`")
  - [x] `apps/api/src/logging/redacted-paths.ts`, used in `logging.module.ts` (plan, "What the logger hides")
  - [x] `apps/api/src/common/errors/problem.exception.ts`: `EmailAlreadyRegisteredException` (FR-006)
  - [x] `apps/api/src/users/`: `email.ts`, `user-account.ts`, `users.repository.ts` and `users.module.ts` (FR-002)
  - [x] `apps/api/src/auth/`: `password-policy.ts`, `password-hasher.ts` and `auth.schemas.ts` (FR-003, FR-004)
  - [x] `apps/api/src/auth/`: `registration.service.ts`, `auth.controller.ts` and `auth.module.ts`; import the module in `apps/api/src/app.module.ts` (FR-001)
  - [x] `.github/workflows/ci.yml`: apply the migrations in the `contract` job before the API starts
  - [x] `tests/repo/contract.check.ts`: apply the migrations before the API starts (plan, "Migrations")

  Finish:
  - [x] `README.md` and `specs/001-monorepo-foundation/quickstart.md`: the migration step, how to register, and that `pnpm contract:check` creates accounts (SC-003)
  - [x] `docs/tasks.md`: set TASK-007 to `done`
  - [x] Run `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, and `pnpm contract:check` against the running API
  - [ ] Do "Check it yourself" by hand
