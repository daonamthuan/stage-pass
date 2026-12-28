# TASK-043: Record who created and changed every row, and when

**Input**: Design documents from `/specs/043-audit-columns/`

**Prerequisites**: spec.md, plan.md, [ADR 0011](../../docs/adr/0011-id-and-audit-columns-in-every-table.md) and the [design of Phase 1](../../docs/design/phase-1.md). No `contracts/`, because no operation and no event changes. Not on `main` yet, and needed first: TASK-042

**Tests**: Required. Every AC has at least one test whose name contains its code (constitution, Principle III).

**Gates**: no code before the owner has approved the spec (gate 1), and before TASK-042 is merged (plan, "When the code starts"). Agents review the code before the owner does (gate 2). This task touches registration, logins and roles, so CodeRabbit reviews it too; ask the owner before posting `@coderabbitai review`. After gate 1, commit and push to `feature/043` without asking; never merge unless asked.

**Goal**: Let the data itself say who did something and when, in the same way in every table.

**Done when**: Every row in every table says who created it, who changed it last and when, no code can store a row without it, and the API answers as before.

**Check it yourself**: the migration does not run on a database that has rows, so empty the local one first. **This deletes everything in it.** It asks before it does so:

```powershell
pnpm --filter @stagepass/api run prisma migrate reset
```

Start the API with a first admin, as in the [README](../../README.md#get-started). The lines below use `admin@example.com` and `first-admin-1`. Ana registers, and the admin makes her an organizer:

```powershell
$ana = Invoke-RestMethod -Method Post -Uri http://localhost:3000/auth/register -ContentType application/json -Body '{"email":"ana43@example.com","password":"correct-horse-1"}'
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

- [ ] TASK-043 Record who created and changed every row, and when, in `apps/api/src/database/` and `apps/api/prisma/`

  Tests, AC-43.1 and AC-43.5 first. They have to fail before the code exists:
  - [ ] `apps/api/test/support/database.ts`: a client that writes test data as a fixed test user (plan, "Tests")
  - [ ] `apps/api/test/support/accounts.ts`, `events.ts` and `seats.ts`: write with a user and without nested writes
  - [ ] `apps/api/test/database/audit-columns.int-spec.ts`: AC-43.1 to AC-43.7, as the plan lists them under "Tests"
  - [ ] `apps/api/test/auth/initial-admin.int-spec.ts`: AC-43.4, the first admin created itself
  - [ ] `apps/api/test/auth/refresh.int-spec.ts`, `users/current-user.int-spec.ts`, `events/browse-events.int-spec.ts`, `events/create-event.int-spec.ts` and `seats/seat-map.int-spec.ts`: write test data with the new client

  Then build:
  - [ ] `apps/api/prisma/schema/`: the columns in all six models and the comment in `schema.prisma`; then the migration `audit_columns` that Prisma generates, with a timestamp newer than every migration on `main` (FR-001, FR-008; plan, "Columns")
  - [ ] `apps/api/src/common/access/acting-user.ts` and `acting-user.interceptor.ts`, and the interceptor in `apps/api/src/app.module.ts` (FR-003, FR-006; plan, "How the columns are filled")
  - [ ] `apps/api/src/database/audit-columns.ts` and `database.module.ts`: fill every write, also in a transaction that is handed on, and refuse one without a user or with a nested write (FR-005, FR-006, FR-007)
  - [ ] `apps/api/src/users/users.repository.ts` and `apps/api/src/auth/sessions/sessions.repository.ts`: name the user where there is no access token (FR-004; plan, "Who the user is")
  - [ ] `apps/api/src/seats/seats.repository.ts` and `seat-map.ts`: read only the columns that the seat map shows (SC-001)
  - [ ] `apps/api/src/events/events.repository.ts`: the type of a new event leaves out the new columns

  Finish:
  - [ ] Check that `packages/contracts/openapi.yaml` has not changed (FR-009)
  - [ ] Measure SC-001 on the running API, before and after, and put the results into the pull request
  - [ ] `README.md`: a local database with rows from before this task has to be emptied once
  - [ ] `docs/tasks.md`: set TASK-043 to `done`
  - [ ] Run the new and changed test files one after the other, `pnpm lint`, `pnpm format:check` and `pnpm typecheck` here, and leave the whole suite and the contract check to CI
  - [ ] Do "Check it yourself" by hand
