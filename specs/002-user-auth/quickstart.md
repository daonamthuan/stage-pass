# Quickstart: Validate User Authentication and Roles

> **Old document.** It is only the source for the specs of tasks 006 to 013 and is deleted after them (TASK-015). Do not implement from it: see [tasks.md](tasks.md).

**Feature**: [spec.md](spec.md) · **Plan**: [plan.md](plan.md) · **Contract**: [contracts/openapi.yaml](contracts/openapi.yaml) · **Data model**: [data-model.md](data-model.md)

Use this guide to check the feature by hand. The automated tests named with AC codes are the real proof; this is the path a reviewer follows. Request and response shapes are in the contract and are not repeated here.

## Prerequisites

- The feature 001 setup works: dependencies installed, Postgres running (`docker compose up -d --wait`), `apps/api/.env` created from `apps/api/.env.example`.
- In `apps/api/.env`, set `JWT_ACCESS_SECRET` to any value of at least 32 characters, and set `INITIAL_ADMIN_EMAIL` / `INITIAL_ADMIN_PASSWORD` (research R10).

## 1. Migrate and start (AC-02.18)

```powershell
pnpm --filter @stagepass/api prisma migrate deploy
pnpm build
pnpm --filter @stagepass/api start
```

Expected: the API starts; `users` contains one `admin` row with the configured email. Restart the API with a different `INITIAL_ADMIN_PASSWORD`: still one row, and the old password still works (AC-02.19).

The commands below use PowerShell against `http://localhost:3000`.

```powershell
$api = 'http://localhost:3000'
function Post($path, $body) { Invoke-RestMethod -Method Post -Uri "$api$path" -ContentType 'application/json' -Body ($body | ConvertTo-Json) }
```

## 2. Register (AC-02.1 to AC-02.4)

```powershell
Post '/auth/register' @{ email = ' Ana@Example.com '; password = 'correct-horse-1' }
```

Expected: 201 with `id`, `email: "ana@example.com"`, `role: "customer"`; no password, no tokens.

Then check the refusals (each answers `application/problem+json` with a `correlationId`):

| Request                                         | Expected                                          |
| ----------------------------------------------- | ------------------------------------------------- |
| Same email again, any case                      | 409 `EMAIL_ALREADY_REGISTERED`                    |
| `password: 'short'`, or `email: 'not-an-email'` | 400 `VALIDATION_FAILED`, `errors` names the field |
| Add `role: 'admin'` to a valid body             | 400 `VALIDATION_FAILED` naming `role`; no account |

## 3. Log in and call the API (AC-02.6 to AC-02.10)

```powershell
$tokens = Post '/auth/login' @{ email = 'ANA@example.com'; password = 'correct-horse-1' }
Invoke-RestMethod -Uri "$api/users/me" -Headers @{ Authorization = "Bearer $($tokens.accessToken)" }
```

Expected: login returns `tokenType`, `accessToken`, `accessTokenExpiresAt` (15 minutes ahead), `refreshToken`, `sessionExpiresAt` (7 days ahead); `/users/me` returns Ana as `customer`.

- A wrong password and an unknown email both give the same 401 `INVALID_CREDENTIALS` body.
- `/users/me` with no header, a changed character in the token, or after 15 minutes: 401 `UNAUTHORIZED`.
- `GET /health/live` and `/health/ready` still work without a token.

## 4. Refresh, reuse and logout (AC-02.20 to AC-02.24)

```powershell
$next = Post '/auth/refresh' @{ refreshToken = $tokens.refreshToken }
```

Expected: a new token pair; `sessionExpiresAt` unchanged.

1. Refresh again with the **old** `$tokens.refreshToken`: 401 `INVALID_REFRESH_TOKEN`. Then refresh with `$next.refreshToken`: also 401, because the reuse revoked the session (AC-02.21). The API log shows one `auth.refresh.reuse_detected` line.
2. Log in twice (two sessions). `Post '/auth/logout' @{ refreshToken = <first session's token> }` returns 204; refreshing that session fails, refreshing the second still works (AC-02.24). Logging out again returns 204 (AC-02.23).

## 5. Roles (AC-02.11 to AC-02.17)

Step 4 revoked Ana's first session, so log her in again (`$ana`), and log in as the initial admin (`$admin`) with the values you set in `apps/api/.env`:

```powershell
$ana = Post '/auth/login' @{ email = 'ana@example.com'; password = 'correct-horse-1' }
$admin = Post '/auth/login' @{ email = '<INITIAL_ADMIN_EMAIL>'; password = '<INITIAL_ADMIN_PASSWORD>' }
$me = Invoke-RestMethod -Uri "$api/users/me" -Headers @{ Authorization = "Bearer $($ana.accessToken)" }
Invoke-RestMethod -Method Put -Uri "$api/users/$($me.id)/role" -ContentType 'application/json' `
  -Headers @{ Authorization = "Bearer $($admin.accessToken)" } -Body '{"role":"organizer"}'
```

Expected: 200 with `role: "organizer"`. `$ana.accessToken` still says `customer`. Refresh her live session with `Post '/auth/refresh' @{ refreshToken = $ana.refreshToken }`: the new access token, and `/users/me` called with it, say `organizer` (AC-02.15). A new login does too.

| Request                                          | Expected                    |
| ------------------------------------------------ | --------------------------- |
| The same `PUT` with Ana's (non-admin) token      | 403 `FORBIDDEN`             |
| The only admin sets their own role to `customer` | 409 `LAST_ADMIN`, unchanged |
| A random UUID as `userId`                        | 404 `NOT_FOUND`             |
| `{"role":"superuser"}`                           | 400 `VALIDATION_FAILED`     |

## 6. Logs (AC-02.27, SC-004)

In the API's log output, each login, failed login, reuse, role change and logout above produced exactly one line with `event: "auth.…"`, an `outcome` and the request's `correlationId`. Search the log for Ana's email, her password and her tokens: no matches.

## 7. Automated checks

The contract check logs in as the initial admin only when the admin variables are in its own environment (research R15); it does not read `apps/api/.env`. Set them in the shell first, to the same values as in that file:

```powershell
$env:INITIAL_ADMIN_EMAIL = '<INITIAL_ADMIN_EMAIL>'
$env:INITIAL_ADMIN_PASSWORD = '<INITIAL_ADMIN_PASSWORD>'
pnpm test
pnpm contract:check
```

Expected: every `AC-02.*` test passes, including the concurrency tests (AC-02.25, SC-005), and the contract check reports no failures.

The SC-009 login benchmark runs separately, with nothing else busy on the machine:

```powershell
pnpm --filter @stagepass/api test:perf
```

Expected: p95 of 50 concurrent logins under 1 s. Record the machine and the p50, p95 and max it prints in `verification.md`.
