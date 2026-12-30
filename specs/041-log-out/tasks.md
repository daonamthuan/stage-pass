# TASK-041: Log out

**Input**: Design documents from `/specs/041-log-out/`

**Prerequisites**: spec.md, plan.md, contracts/openapi.yaml. On `main` already: TASK-012

**Tests**: Required. Every AC has at least one test whose name contains its code (constitution, Principle III).

**Gates**: no code before the owner has approved the spec (gate 1). Agents review the code before the owner does (gate 2). This task touches authentication, so CodeRabbit reviews it too; ask the owner before posting `@coderabbitai review`. After gate 1, commit and push to `feature/041` without asking; never merge unless asked.

**Goal**: Let a user end the session on the device in front of them, so that no copy of its refresh token works any more.

**Done when**: After logging out, no refresh token of that session gets new tokens, and the user's other devices stay logged in.

**Check it yourself**: set up and start the API as in the [README](../../README.md#get-started). There is no new migration. Register an account, then log in twice, as on two devices:

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:3000/auth/register -ContentType application/json -Body '{"email":"ana41@example.com","password":"correct-horse-1"}'
```

```powershell
$phone, $laptop = 1..2 | ForEach-Object { Invoke-RestMethod -Method Post -Uri http://localhost:3000/auth/login -ContentType application/json -Body '{"email":"ana41@example.com","password":"correct-horse-1"}' }
```

Log out on the phone: 204, and the terminal of the API shows `auth.logout.succeeded`. Run the line again: the same 204, without a second event.

```powershell
@{ refreshToken = $phone.refreshToken } | ConvertTo-Json -Compress | curl.exe -i -H "Content-Type: application/json" --data "@-" http://localhost:3000/auth/logout
```

The phone cannot refresh any more: 401 with `"code":"INVALID_REFRESH_TOKEN"`.

```powershell
@{ refreshToken = $phone.refreshToken } | ConvertTo-Json -Compress | curl.exe -i -H "Content-Type: application/json" --data "@-" http://localhost:3000/auth/refresh
```

The laptop still can: 200 with new tokens.

```powershell
@{ refreshToken = $laptop.refreshToken } | ConvertTo-Json -Compress | curl.exe -i -H "Content-Type: application/json" --data "@-" http://localhost:3000/auth/refresh
```

- [x] TASK-041 Log out, in `apps/api/src/auth/`

  Contract first:
  - [x] `packages/contracts/openapi.yaml`: take over what [contracts/openapi.yaml](contracts/openapi.yaml) adds, `POST /auth/logout` and `LogoutRequest`; then generate and build the types

  Tests (take them from `feature/002-impl` where they exist, and replace the old codes):
  - [x] `apps/api/test/support/accounts.ts`: log out with a token
  - [x] `apps/api/test/auth/logout.int-spec.ts`: AC-41.1 to AC-41.6 and SC-002, as the plan lists them, on a database whose default is `REPEATABLE READ`; the search of the log is its last test (FR-007)
  - [x] `apps/api/test/auth/public-operations.int-spec.ts`: AC-41.1, `POST /auth/logout` in the approved list (FR-002)
  - [x] `apps/api/test/auth/security-events-log-level.int-spec.ts`: AC-41.6 at `LOG_LEVEL=fatal`
  - [x] `apps/api/src/auth/auth.schemas.spec.ts`: AC-41.4 at the exact limits of the contract

  Then build:
  - [x] `apps/api/src/common/security-events/security-event.logger.ts`: `loggedOut` (FR-006; plan, "The security event")
  - [x] `apps/api/src/auth/sessions/sessions.repository.ts`: `endByToken`, and one function that ends a session for it and for the second use of a refresh token (FR-001, FR-003, FR-005; plan, "From a refresh token to an ended session")
  - [x] `apps/api/src/auth/logout.service.ts`: the event, only if a session ended (FR-004, FR-006)
  - [x] `apps/api/src/auth/auth.schemas.ts`, `auth.controller.ts` and `auth.module.ts`: the public operation with its 204 (FR-002, FR-004)

  Finish:
  - [x] `README.md`: how to log out, logging out among the operations without an access token, and the status line (SC-001)
  - [x] `docs/tasks.md`: set TASK-041 to `done`
  - [x] Run the new and changed test files, `pnpm lint`, `pnpm format:check` and `pnpm typecheck` here, and leave the whole suite and the contract check to CI
  - [x] Do "Check it yourself" by hand
