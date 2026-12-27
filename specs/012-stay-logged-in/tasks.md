# TASK-012: Stay logged in

**Input**: Design documents from `/specs/012-stay-logged-in/`

**Prerequisites**: spec.md, plan.md, contracts/openapi.yaml. On `main` already: TASK-010

**Tests**: Required. Every AC has at least one test whose name contains its code (constitution, Principle III).

**Gates**: no code before the owner has approved the spec (gate 1), and none before TASK-040 is merged ([plan.md](plan.md#when-the-code-started)). Agents review the code before the owner does (gate 2). This task touches authentication, so CodeRabbit reviews it too, after the owner agreed to call it. After gate 1, commit and push to `feature/012` without asking; never merge unless asked.

**Goal**: Let users go on without typing their password every 15 minutes, and make a stolen refresh token end the session instead of keeping a thief logged in.

**Done when**: A user gets new tokens for up to 7 days after a login, each refresh token works once, and using one a second time ends the session.

**Check it yourself**: set up and start the API as in the [README](../../README.md#get-started), and run the migrate step again, because this task brings a migration. The first two lines register an account and log in. The third refreshes and shows the new tokens.

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:3000/auth/register -ContentType application/json -Body '{"email":"ana12@example.com","password":"correct-horse-1"}'
```

```powershell
$login = Invoke-RestMethod -Method Post -Uri http://localhost:3000/auth/login -ContentType application/json -Body '{"email":"ana12@example.com","password":"correct-horse-1"}'
```

```powershell
($new = Invoke-RestMethod -Method Post -Uri http://localhost:3000/auth/refresh -ContentType application/json -Body (@{ refreshToken = $login.refreshToken } | ConvertTo-Json))
```

Use the first refresh token again: 401 with `"code":"INVALID_REFRESH_TOKEN"`, and the terminal of the API shows `auth.refresh.reuse_detected`.

```powershell
@{ refreshToken = $login.refreshToken } | ConvertTo-Json -Compress | curl.exe -i -H "Content-Type: application/json" --data "@-" http://localhost:3000/auth/refresh
```

The newest refresh token gets the same 401 now, because the session has ended.

```powershell
@{ refreshToken = $new.refreshToken } | ConvertTo-Json -Compress | curl.exe -i -H "Content-Type: application/json" --data "@-" http://localhost:3000/auth/refresh
```

- [x] TASK-012 Stay logged in, in `apps/api/src/auth/`

  Contract first:
  - [x] `packages/contracts/openapi.yaml`: take over what [contracts/openapi.yaml](contracts/openapi.yaml) adds, `POST /auth/refresh` and `RefreshRequest`, and the changed descriptions; then generate and build the types

  Tests (take them from `feature/002-impl` where they exist, and replace the old codes):
  - [x] `apps/api/test/support/accounts.ts`: refresh with a token; `apps/api/test/support/locks.ts` and `refused-commits.ts`: wait until requests wait for a lock, and let the database refuse a commit, taken out of `apps/api/test/users/change-role.int-spec.ts`, which then uses them
  - [x] `apps/api/test/auth/refresh.int-spec.ts`: on a database whose default is `REPEATABLE READ`; first AC-12.3 with 10 requests at the same moment, which must fail while the condition is missing (plan, "Tests"); then the rest of AC-12.3, AC-12.1, AC-12.2, AC-12.4, AC-12.5 for a refused commit, AC-12.7, and AC-12.6 with the search of the log as its last test
  - [x] `apps/api/test/database/stalled-database.int-spec.ts`: AC-12.5 for a refresh that waits too long
  - [x] `apps/api/test/auth/security-events-log-level.int-spec.ts`: AC-12.7 at `LOG_LEVEL=fatal`
  - [x] `apps/api/test/auth/public-operations.int-spec.ts`: AC-12.1, `POST /auth/refresh` in the approved list
  - [x] `apps/api/src/auth/auth.schemas.spec.ts`: AC-12.4 at the exact limits of the contract

  Then build:
  - [x] `apps/api/prisma/schema.prisma` and the migration `refresh`: `revoked_at` and `used_at`, with a timestamp newer than every migration on `main` (plan, "Columns")
  - [x] `apps/api/src/common/security-events/security-event.logger.ts`: `refreshTokenReused` (FR-009; plan, "The security event")
  - [x] `apps/api/src/auth/sessions/sessions.repository.ts`: `refresh`, one transaction (FR-003, FR-004, FR-005, FR-007, FR-008; plan, "From a refresh token to new tokens" and "How exactly one request wins")
  - [x] `apps/api/src/auth/refresh.service.ts`: the event, the refusal with its new code and the new access token (FR-001, FR-002, FR-006, FR-009, FR-010)
  - [x] `apps/api/src/auth/auth.schemas.ts`, `auth.controller.ts` and `auth.module.ts`: the public operation, whose answer no cache may store (FR-001, FR-008)

  Finish:
  - [x] `README.md`: how to refresh, that a new role counts from the next login or refresh on, refreshing among the operations without an access token, and the status line (SC-001)
  - [x] `docs/tasks.md`: set TASK-012 to `done`
  - [x] Run the new and changed test files, `pnpm lint`, `pnpm format:check` and `pnpm typecheck` here, and leave the whole suite and the contract check to CI
  - [x] Do "Check it yourself" by hand
