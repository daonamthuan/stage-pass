# TASK-042: Record who created and changed every row, and when

**Input**: Design documents from `/specs/042-audit-columns/`

**Prerequisites**: spec.md, plan.md, [ADR 0011](../../docs/adr/0011-id-and-audit-columns-in-every-table.md) and the [design of Phase 1](../../docs/design/phase-1.md). No `contracts/`, because no operation and no event changes.

**Tests**: Required. Every AC has at least one test whose name contains its code (constitution, Principle III).

**Gates**: no new code before the owner has approved the spec (gate 1). The move of the schema and the migration are written already, and so is an earlier way to fill the columns, which this task removes (plan, "In the pull request already"). Agents review the code before the owner does (gate 2). This task touches registration, logins and roles, so CodeRabbit reviews it too; ask the owner before posting `@coderabbitai review`. After gate 1, commit and push to `feature/042` without asking; never merge unless asked.

**Goal**: Let the data itself say who did something and when, in the same way in every table.

**Done when**: Every row in every table says who created it, who changed it last and when, a forgotten user is noticed before the code reaches `main`, and the API answers as before.

**Check it yourself**: the migration does not run on a database that has rows, so empty the local one first. **This deletes everything in it.** It asks before it does so:

```powershell
pnpm --filter @stagepass/api run prisma migrate reset
```

Start the API with a first admin, as in the [README](../../README.md#get-started). The lines below use `admin@example.com` and `first-admin-1`. Ana registers, and the admin makes her an organizer:

```powershell
$ana = Invoke-RestMethod -Method Post -Uri http://localhost:3000/auth/register -ContentType application/json -Body '{"email":"ana42@example.com","password":"correct-horse-1"}'
```

```powershell
$admin = Invoke-RestMethod -Method Post -Uri http://localhost:3000/auth/login -ContentType application/json -Body '{"email":"admin@example.com","password":"first-admin-1"}'
```

```powershell
Invoke-RestMethod -Method Put -Uri "http://localhost:3000/users/$($ana.id)/role" -Headers @{ Authorization = "Bearer $($admin.accessToken)" } -ContentType application/json -Body '{"role":"organizer"}'
```

The table shows two rows; the names in this line are those of `.env.example`. The admin has its own ID in both columns. Ana has her own in `created_by` and that of the admin in `updated_by`:

```powershell
docker compose exec postgres psql -U stagepass -d stagepass -c "select email, id, created_by, updated_by, created_at, updated_at from users"
```

This one lists the tables that lack one of the columns, and finds none:

```powershell
docker compose exec postgres psql -U stagepass -d stagepass -c "select table_name from information_schema.columns where table_schema = 'public' and table_name <> '_prisma_migrations' group by table_name having count(*) filter (where column_name in ('id', 'created_at', 'created_by', 'updated_at', 'updated_by')) < 5"
```

- [x] TASK-042 Record who created and changed every row, and when, in `apps/api/src/`, `apps/api/prisma/` and `eslint.config.mjs`

  Tests, AC-42.5 and AC-42.6 first. They have to fail before the code exists:
  - [x] `apps/api/test/support/database.ts`: the ID of the test user, and no client of its own any more (plan, "Tests")
  - [x] `apps/api/test/support/accounts.ts`, `events.ts` and `seats.ts`: write as the test user (plan, "Tests")
  - [x] `apps/api/test/database/audit-columns.int-spec.ts`: AC-42.1 to AC-42.5 and AC-42.7, as the plan lists them under "Tests" (FR-002)
  - [x] `tests/repo/gates.check.ts` and `tests/repo/fixtures/lint/change-without-user.ts`: AC-42.6
  - [x] `apps/api/test/auth/initial-admin.int-spec.ts`: AC-42.4, the first admin created itself
  - [x] `apps/api/test/auth/refresh.int-spec.ts`, `users/current-user.int-spec.ts`, `events/browse-events.int-spec.ts`, `events/create-event.int-spec.ts` and `seats/seat-map.int-spec.ts`: change rows as the test user; `create-event.int-spec.ts` also expects the new columns in the stored row
  - [x] `apps/api/src/seats/seat-map.spec.ts`: use the narrower types of `seat-map.ts`

  Then build:
  - [x] `apps/api/prisma/schema/`: one file for each model instead of `schema.prisma`, without a change to any model; `prisma.config.ts`, `.coderabbit.yaml` and DB-MIG-001 name the folder (plan, "One schema file for each model")
  - [x] `apps/api/prisma/schema/`: the columns in all six models, the two users without a default; then the migration `audit_columns` that Prisma generates, with a timestamp newer than every migration on `main` (FR-001, FR-008; plan, "Columns")
  - [x] `eslint.config.mjs` and its copy in `docs/coding-standards.md`: the rule for a change without a user (FR-007; plan, "The lint rule")
  - [x] `apps/api/src/users/users.repository.ts`, `apps/api/src/auth/sessions/sessions.repository.ts` and `apps/api/src/events/events.repository.ts`: name the user at every write (FR-003, FR-004, FR-005, FR-006; plan, "Who writes the user")
  - [x] `apps/api/src/common/access/`, `apps/api/src/database/` and `apps/api/src/app.module.ts`: remove the earlier way (plan, "In the pull request already")
  - [x] `apps/api/src/seats/seats.repository.ts` and `seat-map.ts`: read only the columns that the seat map shows (SC-001)

  Finish:
  - [x] Check that `packages/contracts/openapi.yaml` has not changed (FR-009)
  - [x] Measure SC-001 on the running API, before and after, and put the results into the pull request
  - [x] `README.md`: a local database with rows from before this task has to be emptied once
  - [x] `docs/tasks.md`: set TASK-042 to `done`
  - [x] Run the new and changed test files one after the other, `pnpm lint`, `pnpm format:check` and `pnpm typecheck` here, and leave the whole suite and the contract check to CI (the test files ran in CI only, and the owner merged it knowing that)
  - [x] Do "Check it yourself" by hand
