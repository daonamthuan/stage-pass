# TASK-010: Let an admin change a role

**Input**: Design documents from `/specs/010-change-role/`

**Prerequisites**: spec.md, plan.md, contracts/openapi.yaml. On `main` already: TASK-009

**Tests**: Required. Every AC has at least one test whose name contains its code (constitution, Principle III).

**Gates**: no code before the owner has approved the spec (gate 1), and none while the code of TASK-011 is being written and not merged ([plan.md](plan.md#when-the-code-starts)). Agents review the code before the owner does (gate 2). This task touches authorization, so CodeRabbit reviews it too, after the owner agreed to call it. After gate 1, commit and push to `feature/010` without asking; never merge unless asked.

**Goal**: Let an admin turn a customer into an organizer, and make sure that nobody else can hand out roles and that StagePass always has an admin.

**Done when**: An admin changes the role of any account, everyone else is refused, the last admin cannot disappear, and a new operation says in one line which roles may use it.

**Check it yourself**: set up and start the API as in the [README](../../README.md#get-started). The first line registers two accounts and keeps the answers. The second makes Ana an admin in the local database, because nobody can be the first admin before TASK-011. The third logs Ana in.

```powershell
$ana, $binh = 'ana10@example.com', 'binh10@example.com' | ForEach-Object { Invoke-RestMethod -Method Post -Uri http://localhost:3000/auth/register -ContentType application/json -Body "{`"email`":`"$_`",`"password`":`"correct-horse-1`"}" }
```

```powershell
docker compose exec postgres psql -U stagepass -d stagepass -c "UPDATE users SET role = 'admin' WHERE email = 'ana10@example.com'"
```

```powershell
$login = Invoke-RestMethod -Method Post -Uri http://localhost:3000/auth/login -ContentType application/json -Body '{"email":"ana10@example.com","password":"correct-horse-1"}'
```

Ana makes Binh an organizer: 200 with Binh's ID, email and the role `organizer`.

```powershell
'{"role":"organizer"}' | curl.exe -i -X PUT -H "Content-Type: application/json" -H "Authorization: Bearer $($login.accessToken)" --data "@-" "http://localhost:3000/users/$($binh.id)/role"
```

Ana wants to be a customer: 409 with `"code":"LAST_ADMIN"`, if your database has no other admin.

```powershell
'{"role":"customer"}' | curl.exe -i -X PUT -H "Content-Type: application/json" -H "Authorization: Bearer $($login.accessToken)" --data "@-" "http://localhost:3000/users/$($ana.id)/role"
```

- [x] TASK-010 Let an admin change a role, in `apps/api/src/users/`, `apps/api/src/auth/` and `apps/api/src/common/access/`

  Contract first:
  - [x] `packages/contracts/openapi.yaml`: take over what [contracts/openapi.yaml](contracts/openapi.yaml) adds, `PUT /users/{userId}/role`, `ChangeRoleRequest` and `Forbidden`; then generate and build the types

  Tests (take them from `feature/002-impl` where they exist, and replace the old codes):
  - [x] `apps/api/test/support/accounts.ts`: log in with a role
  - [x] `apps/api/test/users/change-role.int-spec.ts`: first AC-10.4 with two requests at the same moment, which must fail while there is no lock (plan, "Tests"); then the rest of AC-10.4, AC-10.1, AC-10.2 for changing a role, AC-10.3, AC-10.5, AC-10.6, and AC-10.7 with the search of the log as its last test
  - [x] `apps/api/test/auth/roles.int-spec.ts`: AC-10.2 for operations with one role, with two and with none, for every role; also `@Roles()` together with `@Public()`, and the edge case without a database
  - [x] `apps/api/test/auth/security-events-log-level.int-spec.ts`: AC-10.7 at `LOG_LEVEL=fatal`

  Then build:
  - [x] `apps/api/src/common/errors/problem.exception.ts`: `ForbiddenException` and `LastAdminException` (FR-009)
  - [x] `apps/api/src/common/access/roles.decorator.ts`, `apps/api/src/auth/roles.guard.ts`, and the guard after `AccessTokenGuard` in `apps/api/src/auth/auth.module.ts` (FR-002, FR-003; plan, "The role check"). FR-004 needs no new code, because the login reads the stored role already
  - [x] `apps/api/src/common/security-events/security-event.logger.ts`: `roleChanged` (FR-008; plan, "The security event")
  - [x] `apps/api/src/users/users.repository.ts`: `changeRole`, one transaction behind the lock (FR-005, FR-006, FR-007; plan, "From a request to the new role" and "How the database keeps one admin")
  - [x] `apps/api/src/users/users.schemas.ts`, `users.service.ts`, `users.controller.ts` and `users.module.ts`: the operation, and the event after the commit (FR-001, FR-007, FR-008)

  Finish:
  - [x] `README.md`: how to change a role, with the first admin set by hand until TASK-011, and the status line (SC-001)
  - [x] `docs/tasks.md`: set TASK-010 to `done`
  - [x] Run the new and changed test files, `pnpm lint`, `pnpm format:check` and `pnpm typecheck` here, and leave the whole suite and the contract check to CI
  - [x] Do "Check it yourself" by hand
