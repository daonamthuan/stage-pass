# TASK-011: Create the first admin from configuration

**Input**: Design documents from `/specs/011-first-admin/`

**Prerequisites**: spec.md and plan.md. On `main` already: TASK-008. No `contracts/`, because no endpoint and no event changes

**Tests**: Required. Every AC has at least one test whose name contains its code (constitution, Principle III).

**Gates**: no code before the owner has approved the spec (gate 1), and before TASK-009 is merged (plan, "When the code starts"). Agents review the code before the owner does (gate 2). This task touches authentication, so CodeRabbit reviews it too. After gate 1, commit and push to `feature/011` without asking; never merge unless asked.

**Goal**: Have someone who can administer StagePass, without anyone editing the database.

**Done when**: An operator who configures an email address and a password can log in as an admin after the API has started, and no later start changes an account.

**Check it yourself**: set up the API as in the [README](../../README.md#get-started), and stop it if it is running. In the terminal where you start it, run these lines. Your database keeps this admin, so if others can reach your API, use a password of your own here and in the login below. The log has the line `Initial admin created`.

```powershell
$env:INITIAL_ADMIN_EMAIL = 'admin@example.com'
```

```powershell
$env:INITIAL_ADMIN_PASSWORD = 'first-admin-1'
```

```powershell
pnpm --filter @stagepass/api start
```

In a second terminal, the first line answers 200 with two tokens. The second shows one `admin`; the names in it are those of `.env.example`.

```powershell
'{"email":"admin@example.com","password":"first-admin-1"}' | curl.exe -i -H "Content-Type: application/json" --data "@-" http://localhost:3000/auth/login
```

```powershell
docker compose exec postgres psql -U stagepass -d stagepass -c "select email, role from users where role = 'admin'"
```

Stop the API, set another password in the first terminal and start it again: the login above still answers 200.

- [x] TASK-011 Create the first admin from configuration, in `apps/api/src/auth/` and `apps/api/src/config/`

  Tests (take them from `feature/002-impl` where they exist, and replace the old codes):
  - [x] `apps/api/test/support/app.ts`: an option for the configured admin; without it, both variables are removed from the environment
  - [x] `apps/api/test/auth/initial-admin.int-spec.ts`: AC-11.1 to AC-11.6 and SC-003, as the plan lists them under "Tests"
  - [x] `apps/api/src/config/env.schema.spec.ts`: AC-11.6 and AC-11.7, also for the placeholder of `.env.example`

  Then build:
  - [x] `apps/api/src/common/validation/validation-messages.ts`: the text for a variable that is missing next to the other one (FR-005)
  - [x] `apps/api/src/config/env.schema.ts` and `apps/api/.env.example`: the two variables (FR-005; plan, "Configuration")
  - [x] `apps/api/src/users/users.repository.ts`: `createIfAbsent` (FR-002, FR-003; plan, "One statement for every case")
  - [x] `apps/api/src/auth/initial-admin.seeder.ts` and `auth.module.ts`: create the admin before the port opens, log the outcome, and never stop the start (FR-001, FR-004, FR-006)

  Finish:
  - [x] Try the test of AC-11.4 once with a look-up before an ordinary insert, and see it fail (FR-003)
  - [x] `README.md`: the two variables in the table of environment files, and a section on the first admin: how to create one, single quotes around the password, that later starts change nothing, and that both variables can go afterwards (SC-001)
  - [x] `docs/tasks.md`: set TASK-011 to `done`
  - [x] Run `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, and `pnpm contract:check` against the running API
  - [x] Do "Check it yourself" by hand
