# TASK-020: Log out on all devices at once

**Input**: Design documents from `/specs/020-log-out-everywhere/`

**Prerequisites**: spec.md, plan.md, contracts/openapi.yaml. On `main` already: TASK-041

**Tests**: Required. Every AC has at least one test whose name contains its code (constitution, Principle III).

**Gates**: no code before the owner has approved the spec (gate 1). Agents review the code before the owner does (gate 2). This task touches authentication, so CodeRabbit reviews it too; ask the owner before posting `@coderabbitai review`. After gate 1, commit and push to `feature/020` without asking; never merge unless asked.

**Goal**: Let a user end sessions on devices that they cannot reach any more.

**Done when**: One request from any device ends every session of the account, and no refresh token from before works afterwards.

**Check it yourself**: set up and start the API as in the [README](../../README.md#get-started). There is no new migration. Register an account, then log in twice, as on two devices:

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:3000/auth/register -ContentType application/json -Body '{"email":"ana20@example.com","password":"correct-horse-1"}'
```

```powershell
$phone, $laptop = 1..2 | ForEach-Object { Invoke-RestMethod -Method Post -Uri http://localhost:3000/auth/login -ContentType application/json -Body '{"email":"ana20@example.com","password":"correct-horse-1"}' }
```

The phone is lost. Log out everywhere from the laptop: 204, and the terminal of the API shows `auth.logout_all.succeeded` with `"sessionCount":2`. Run the line again: the same 204, without a second event.

```powershell
curl.exe -i -X POST -H "Authorization: Bearer $($laptop.accessToken)" http://localhost:3000/auth/logout-all
```

The phone cannot refresh any more: 401 with `"code":"INVALID_REFRESH_TOKEN"`. The same line with `$laptop` gets the same answer.

```powershell
@{ refreshToken = $phone.refreshToken } | ConvertTo-Json -Compress | curl.exe -i -H "Content-Type: application/json" --data "@-" http://localhost:3000/auth/refresh
```

- [x] TASK-020 Log out on all devices at once, in `apps/api/src/auth/`

  Contract first:
  - [x] `packages/contracts/openapi.yaml`: take over what [contracts/openapi.yaml](contracts/openapi.yaml) adds, `POST /auth/logout-all`; then generate and build the types

  Tests:
  - [x] `apps/api/test/support/accounts.ts`: log out everywhere with an access token
  - [x] `apps/api/test/auth/logout-all.int-spec.ts`: AC-20.1 to AC-20.6 and SC-002, as the plan lists them, on a database whose default is `REPEATABLE READ`; the search of the log is its last test
  - [x] `apps/api/test/auth/security-events-log-level.int-spec.ts`: AC-20.6 at `LOG_LEVEL=fatal`

  Then build:
  - [x] `apps/api/src/common/security-events/security-event.logger.ts`: `loggedOutEverywhere`, with a number among its fields (FR-007; plan, "The security event")
  - [x] `apps/api/src/auth/sessions/sessions.repository.ts`: `endAllOf`, one update (FR-001, FR-003, FR-005, FR-006; plan, "From an access token to ended sessions")
  - [x] `apps/api/src/auth/logout.service.ts`: `logOutEverywhere`, with the event only if a session ended (FR-004, FR-007)
  - [x] `apps/api/src/auth/auth.controller.ts`: the operation with its 204, for every role, with the account from `@CurrentUser()` (FR-001, FR-002)

  Finish:
  - [x] `README.md`: how to log out everywhere, next to logging out, and the status line (SC-001)
  - [x] `docs/tasks.md`: set TASK-020 to `done`
  - [x] Run the new and changed test files, `pnpm lint`, `pnpm format:check` and `pnpm typecheck` here, and leave the whole suite and the contract check to CI
  - [x] Do "Check it yourself" by hand
