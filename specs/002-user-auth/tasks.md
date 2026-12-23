---
description: 'Task list for feature 002 — User Authentication and Roles'
---

# Tasks: User Authentication and Roles

**Input**: Design documents from `specs/002-user-auth/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/openapi.yaml](contracts/openapi.yaml), [quickstart.md](quickstart.md)

**Tests**: Required. Constitution Principle III says every AC needs a passing test whose name starts with its code. The [plan's AC → test map](plan.md#ac--test-map) is the source for every test task below. Test types follow [TS-TEST-002](../../docs/coding-standards.md#ts-test-002-four-test-types). Each story writes its integration tests first; they must fail before the story's implementation tasks (test-first is recommended for the concurrency ACs AC-02.2, AC-02.16 and AC-02.25).

**Branch**: `feature/002-impl`, cut from `main` after feature 001 and these documents were merged. All paths below assume 001's layout. Every new integration test file (under `apps/api/test/auth/`, `users/` and `perf/`) starts its own database through `apps/api/test/support/database.ts` (T008); feature 001's integration tests keep their own setup (T010).

**Pace**: per CLAUDE.md, `/speckit-implement` does one story at a time and stops for review. Never commit or push unless asked.

## Stories at a glance

Read this table to follow the feature. The `T` tasks below are the working notes for whoever implements a story.

| Story                         | When it is done                                                        | ACs                           | Tasks     | Status |
| ----------------------------- | ---------------------------------------------------------------------- | ----------------------------- | --------- | ------ |
| Groundwork                    | Non-public routes refuse calls without a token; one error format       | –                             | T001–T021 | Done   |
| 1. Register                   | A visitor can create a customer account                                | AC-02.1 – AC-02.5             | T022–T025 | Done   |
| 2. Log in                     | A user can log in and call the API as themselves (Phase 0 milestone)   | AC-02.6 – AC-02.10            | T026–T033 | Done   |
| 3. Enforce roles              | A caller with the wrong role is refused; nothing is public by accident | AC-02.11 – AC-02.13           | T034–T036 | Done   |
| 4. Change a role              | An admin can promote a customer, and one admin always remains          | AC-02.14 – AC-02.17, AC-02.28 | T037–T040 | Done   |
| 5. First admin                | A new deployment already has an admin account                          | AC-02.18 – AC-02.19           | T041–T042 | Done   |
| 6. Stay logged in and log out | A session lasts up to 7 days without a new login, and can be ended     | AC-02.20 – AC-02.26           | T043–T046 | Done   |
| Final checks                  | Logs leak no secrets, login is fast enough, and the PR is ready        | AC-02.27                      | T047–T052 | To do  |

Story numbers match the user stories in [spec.md](spec.md); the label `US1` on a task means Story 1. AC-02.27 is written under Story 3 in the spec, but it needs every action, so the final checks prove it. All ACs belong to spec story code `US-02`. "Phase" always means a roadmap phase.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: The user story the task belongs to (US1–US6)
- All code follows [docs/coding-standards.md](../../docs/coding-standards.md); `apps/api/` is abbreviated as `api/` only where the full path is already given in the same task

---

## Groundwork

**Goal**: every request goes through one login check and one error format, so each story only adds its own behaviour.

### Setup

**Purpose**: Dependencies, configuration, schema and test support that every story uses.

- [x] T001 Add `@nestjs/jwt` (the major that supports NestJS 12) and `argon2` to `apps/api/package.json` (research R1, R2). Prove `argon2` works on Node 26 with a throwaway hash-and-verify script on Windows locally and on Linux (a CI run or a `node:26` container). If its prebuilt binary fails on either, use `@node-rs/argon2` instead and update research R1 and ADR 0004 to say so.
- [x] T002 Copy [contracts/openapi.yaml](contracts/openapi.yaml) over `packages/contracts/openapi.yaml` (the reviewed contract lands in the shared file before any code; CLAUDE.md, Paths), then run `pnpm --filter @stagepass/contracts generate` and `build`, and confirm `components['schemas']` in `packages/contracts/generated/openapi.d.ts` contains `UserAccount`, `TokenPair`, `Problem`, `RegisterRequest`, `LoginRequest`, `RefreshRequest`, `LogoutRequest`, `RoleChangeRequest` and `Role`. Do not change the contract's content here; a needed change goes back to the spec's copy first. Then run `pnpm contract:check` against the API: on PR 15, Schemathesis 4 crashed on this contract with `RuntimeError: generator raised StopIteration` (exit 2) before any request. Find the construct that triggers it, fix it (in both contract copies if the contract is at fault; it was not, see research R15), and record the cause in research R15. Until the endpoints exist the check reports their 404s; that is expected until US6 lands.
- [x] T003 [P] Write unit tests in `apps/api/src/config/env.schema.spec.ts`, named with `FR-009` and `FR-016` (no AC covers config):
  - a missing `JWT_ACCESS_SECRET` and one shorter than 32 characters are reported by name
  - `INITIAL_ADMIN_EMAIL` without `INITIAL_ADMIN_PASSWORD` (and the reverse) names both variables
  - an invalid initial-admin email or a 7-character password is reported by name
  - no error message contains a variable's value
- [x] T004 Implement the new variables in `apps/api/src/config/env.schema.ts` (research R10): `AppConfig` gains `jwtAccessSecret` and an optional `initialAdmin: { email, password }`. Config only validates the values; normalizing the email is the seeder's job (T042). Add placeholders to `apps/api/.env.example` with a comment that real values never go in git (SEC-SECRET-001).
- [x] T005 Add a `perf` Jest project to `apps/api/jest.config.ts` matching `test/perf/**/*.perf-spec.ts`, excluded from the `unit` and `integration` projects, and a `test:perf` script to `apps/api/package.json` (after T001, which edits the same file) that runs only that project, in band (research R13). `pnpm test` must not run it.
- [x] T006 Add the models to `apps/api/prisma/schema.prisma` and create the first migration with `pnpm --filter @stagepass/api prisma migrate dev --name auth` (research R11). Every column, type, default, nullability, unique index, foreign key (`ON DELETE CASCADE`) and index follows data-model.md exactly: `users.id`, `users.email`, `users.password_hash`, `users.role`, `users.created_at`, `users.updated_at`; `sessions.id`, `sessions.user_id`, `sessions.created_at`, `sessions.expires_at`, `sessions.revoked_at`, `sessions.revoked_reason`; `refresh_tokens.id`, `refresh_tokens.session_id`, `refresh_tokens.token_digest`, `refresh_tokens.created_at`, `refresh_tokens.used_at`; enums `role` and `session_revoked_reason`. Commit the generated `migrations/` folder. Review the SQL: `char(64)` for `token_digest`, `gen_random_uuid()` defaults, snake_case names via `@map`/`@@map`.
- [x] T007 Update `.github/workflows/ci.yml`: the `contract` job sets CI-only `JWT_ACCESS_SECRET`, `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_PASSWORD` in its `env`, and runs `pnpm --filter @stagepass/api prisma migrate deploy` before starting the API (research R11, R15). No other job needs the variables, because integration tests set their own.
- [x] T008 Create `apps/api/test/support/database.ts` (research R11): `startDatabase()` starts a `postgres:18-alpine` Testcontainers instance, runs `prisma migrate deploy` against it as a child process with its `DATABASE_URL`, and returns the URL and a `stop()` function. Refactor nothing in feature 001's existing tests.
- [x] T009 [P] Create the remaining helpers in `apps/api/test/support/`:
  - `app.ts`: builds the Nest app from `AppModule` with a given `DATABASE_URL`, a test `JWT_ACCESS_SECRET` and optional initial-admin values, and captures every log line through the existing `LOG_DESTINATION` provider. Start one app per test file: `nestjs-pino` keeps the first app's logger for the whole process, so a second app's request lines never reach its own capture
  - `log-capture.ts`: lets a test read and filter captured lines (by `event`, by `correlationId`)
  - `accounts.ts`: helpers to register, log in and fetch tokens for a test account over HTTP

- [x] T010 [P] Update feature 001's tests for the new required configuration, after T006 and before T020:
  - `apps/api/test/health.int-spec.ts` and `apps/api/test/correlation-id.int-spec.ts`: set a test `JWT_ACCESS_SECRET` (at least 32 characters) in `process.env` next to `DATABASE_URL`
  - `tests/repo/contract.check.ts`: add `JWT_ACCESS_SECRET` to the API's `env`, and run `pnpm --filter @stagepass/api prisma migrate deploy` against the test container before starting the API, so Schemathesis's calls to the auth operations find their tables
  - `apps/api/test/correlation-id.int-spec.ts` uses the T009 helpers, and its `LOG_LEVEL=warn` case moves to `correlation-id-log-level.int-spec.ts`: as the second app in its file it could never fail (T009, one app per test file)
  - every AC-01 test still passes, except AC-01.15's "matches the real contract" case, which fails until US6 because the contract lists endpoints that don't exist yet (T002)

**Checkpoint**: dependencies install, config validates, the migration applies to a fresh container, and the existing feature 001 tests still pass.

### Shared building blocks

**Purpose**: The error format, validation, security-event logging, hashing, access tokens and the secure-by-default guard. Every story needs these.

**⚠️ CRITICAL**: no user story work starts until this part is complete.

- [x] T011 [P] Write unit tests in `apps/api/src/common/errors/problem-details.filter.spec.ts` (research R5; data-model.md "Problem"):
  - a `ProblemException` becomes its status with an `application/problem+json` body of `status`, `title`, `code`, `detail`, `correlationId`
  - Nest's `NotFoundException` (unknown route) → 404 `NOT_FOUND`
  - body-parser errors as NestJS 12.6 delivers them (research R5): a `BadRequestException` whose `cause.type` is `'entity.parse.failed'` → 400 `VALIDATION_FAILED` with one `errors` entry whose `field` is empty; an `HttpException` with status 413 whose `cause.type` is `'entity.too.large'` → 413 `PAYLOAD_TOO_LARGE`
  - other `HttpException`s map by status (400, 401, 403, 404, 413 to their codes; any other 4xx → `REQUEST_REJECTED`)
  - any other error → 500 `INTERNAL_ERROR` without `detail`, and the error is logged with its stack

  Also add integration cases to `apps/api/test/correlation-id.int-spec.ts`, named with `AC-01.8` (after T010, which edits the same file; research R5, "JSON bodies are parsed after the logger"). For a body that is not valid JSON (400) and one over the size limit (413), sent with `X-Correlation-Id`: the response header and the problem body's `correlationId` both equal the sent value, and exactly one request line is logged with it. They fail until T012.

- [x] T012 Implement `apps/api/src/common/errors/`: `problem.ts` (the `Problem` type from `@stagepass/contracts`), `problem.exception.ts` with one subclass per code in data-model.md "Problem" (for example `ValidationFailedException`, `UnauthorizedException`, `LastAdminException`), and `problem-details.filter.ts`. Register the filter as `APP_FILTER` in `apps/api/src/app.module.ts`, not in `main.ts` (ADR 0005). Unauthorized problems set `WWW-Authenticate: Bearer`. Then move JSON parsing behind the logger (research R5): add `express` to `apps/api/package.json` (and `@types/express` as a dev dependency); create `apps/api/src/common/http/body-parsing.module.ts`, which applies `express.json()` to every route, and `app-options.ts` beside it, which exports `{ bodyParser: false }`; import the module in `app.module.ts`; and pass the options in `main.ts`, `test/support/app.ts` and `test/health.int-spec.ts`.
- [x] T013 Change the readiness check in `apps/api/src/health/health.controller.ts` to set 503 through `@Res({ passthrough: true })` instead of throwing (research R5), so the filter never rewrites the `ReadinessResponse` body. Feature 001's `health.int-spec.ts` must pass unchanged.
- [x] T014 [P] After T012, write `apps/api/src/common/validation/zod-validation.pipe.spec.ts`, then implement `zod-validation.pipe.ts` (research R6): Zod issues become `ValidationFailedException` with one `{ field, message }` per issue (`field` is the dotted path); an unknown key in a `.strict()` schema is named as its own field.
- [x] T015 [P] After T012, create `apps/api/src/common/security-events/security-events.module.ts` and `security-event.logger.ts` with a unit spec (research R12): one method per event in research R12's table, each writing one `info` line through `PinoLogger` with `event`, `outcome` and that event's fields, at every `LOG_LEVEL`. The parameter types have no email, password or token fields, so the compiler prevents leaking them.
- [x] T016 [P] Add `password`, `refreshToken` and `accessToken`, at the top level and as `*.password` etc., to the `redact` list of `apps/api/src/logging/logging.module.ts`, kept in `redacted-paths.ts` with a unit spec (research R12).
- [x] T017 [P] Implement `apps/api/src/users/email.ts` (`normalizeEmail`: trim, lower-case; data-model.md `users.email`) and `apps/api/src/auth/password-policy.ts` (length in code points; contract `Password`), each with a unit spec covering spaces, mixed case, and 7/8/128/129-character and multi-code-unit passwords.
- [x] T018 [P] Implement `apps/api/src/auth/password-hasher.ts` with a unit spec (research R1, R13; data-model.md `users.password_hash`): argon2id with the R1 parameters; `hash`, `verify`, and `verifyAgainstDummy` (a dummy hash computed once at module init, always returning false). Spec: same password twice gives different hashes starting with `$argon2id$v=19$m=19456,t=2,p=1$`; a wrong password and a malformed stored hash both verify false.
- [x] T019 [P] Implement `apps/api/src/auth/tokens/access-token.service.ts` with a unit spec (research R2; data-model.md "Access token"): `sign({ userId, role, sessionId })` returns the token and its expiry (15 minutes); `verify` pins HS256, `iss` and `aud`, and rejects a tampered signature, `alg: none`, a wrong issuer or audience, and an expired token (inject a clock).
- [x] T020 Implement `apps/api/src/auth/access/`: `public.decorator.ts`, `current-user.decorator.ts` (metadata and request access only; they import nothing from the rest of `auth/`), and `access-token.guard.ts` with a unit spec (skips `@Public()` handlers; otherwise requires a valid bearer token, attaches `{ userId, role, sessionId }`, else 401 `UNAUTHORIZED`). Create `apps/api/src/auth/auth.module.ts` (JwtModule configured from `APP_CONFIG`, the guard registered as `APP_GUARD`, `CLOCK` from `common/clock.ts` provided as the system clock for T019's service), import `AuthModule` and `SecurityEventsModule` in `app.module.ts` (`UsersModule` follows in T021), and mark both health controllers `@Public()`. Feature 001's health and correlation-ID tests (updated in T010) must still pass.
- [x] T021 Implement `apps/api/src/users/users.module.ts`, `users.repository.ts` (`role.ts`, the `Role` type from the contract, already came with T019) with `create`, `findByEmail` and `findById`. `create` maps Prisma `P2002` on `users.email` to `EmailAlreadyRegisteredException` (data-model.md `users.email`). The module exports the repository for `AuthModule`, imports `DatabaseModule` and nothing from `auth/`, and is imported in `app.module.ts`. `test/users/users.repository.int-spec.ts` covers the three methods against real Postgres.

**Checkpoint**: the API starts with the guard active, health checks stay public, every other route answers 401 problem details, and all feature 001 tests pass.

---

## Story 1: Register (P1) 🎯 MVP

**Goal**: a visitor creates a customer account with email and password.

**Independent Test**: register a new email and see a customer account; repeat the email and send invalid input, and see each refused (spec US1).

### Tests (write first; they must fail before T023–T025)

- [x] T022 [P] [US1] Write `apps/api/test/auth/register.int-spec.ts` per the AC → test map: AC-02.1, AC-02.2 (including 20 parallel registrations of one email → exactly one 201, SC-005), AC-02.3 (including a 10,000-character password, with a spy proving the hasher is never called), AC-02.4, AC-02.5.

### Implementation

- [x] T023 [P] [US1] Create `apps/api/src/auth/auth.schemas.ts` with `RegisterRequestSchema`: `.strict()`, email normalized by `normalizeEmail` before the email check (data-model.md `users.email`), password checked by `password-policy.ts`, typed `satisfies z.ZodType<components['schemas']['RegisterRequest']>` (research R6). Because that check is one-way, add `apps/api/src/auth/auth.schemas.spec.ts` with contract boundary tests: a 320-character raw email with surrounding spaces that normalizes to a valid 254-character address is accepted, 8- and 128-character passwords are accepted, and the values just outside each limit are rejected.
- [x] T024 [US1] Implement `apps/api/src/auth/registration.service.ts`: hash the password, create the user with role `customer` (data-model.md `users.role`), return `{ id, email, role }`. No session, no tokens (AC-02.1).
- [x] T025 [US1] Create `apps/api/src/auth/auth.controller.ts` with `POST /auth/register` (`@Public()`, 201, body through `ZodValidationPipe`), and register the controller and service in `auth.module.ts`. T022 passes.

**Checkpoint**: registration works end to end and AC-02.1 to AC-02.5 pass.

---

## Story 2: Log in (P1) 🎯 MVP

**Goal**: a registered user logs in, receives tokens and calls protected endpoints. This is the Phase 0 milestone.

**Independent Test**: log in, call `/users/me` with the token; repeat with wrong credentials and bad tokens and see each refused (spec US2).

### Tests (write first; they must fail before T029–T033)

- [x] T026 [P] [US2] Write `apps/api/test/auth/login.int-spec.ts`: AC-02.6 and AC-02.7 (including SC-006: identical status and body apart from `correlationId`).
- [x] T027 [P] [US2] Write `apps/api/test/auth/access-token.int-spec.ts`: AC-02.9 (no header, `Bearer abc`, flipped signature byte, `alg: none`, wrong issuer, expired token signed with a past clock; each 401 `UNAUTHORIZED` with `WWW-Authenticate: Bearer`) and AC-02.10.
- [x] T028 [P] [US2] Write `apps/api/test/users/current-user.int-spec.ts`: AC-02.8, including a valid token whose user row was deleted → 401.

### Implementation

- [x] T029 [P] [US2] Implement `apps/api/src/auth/sessions/refresh-token.ts` with a unit spec (research R3; data-model.md `refresh_tokens.token_digest`): `generateRefreshToken()` (32 random bytes, base64url) and `digestRefreshToken()` (SHA-256, lower-case hex). The spec is named with AC-02.26: a digest is 64 hex characters and never equals its token.
- [x] T030 [US2] Implement `startSession(userId)` in `apps/api/src/auth/sessions/sessions.repository.ts`: in one transaction, insert the session with `expires_at` = now + 7 days (data-model.md `sessions.expires_at`) and its first refresh token digest (data-model.md `refresh_tokens.token_digest`, `refresh_tokens.used_at` null). Returns the session ID, its expiry and the plain refresh token.
- [x] T031 [US2] Implement `apps/api/src/auth/login.service.ts` (research R13): normalize the email; unknown email → `verifyAgainstDummy`, log `auth.login.failed` with reason `unknown_email`, throw 401 `INVALID_CREDENTIALS`; wrong password → same response, reason `wrong_password` with `userId`; success → `startSession`, sign the access token, log `auth.login.succeeded`, return the `TokenPair`.
- [x] T032 [US2] Add `LoginRequestSchema` (presence and maximum lengths only, research R6) to `auth.schemas.ts` and `POST /auth/login` (`@Public()`, 200) to `auth.controller.ts`. T026 and T027 pass.
- [x] T033 [US2] Implement `apps/api/src/users/users.service.ts` (`getCurrentUser`: 401 `UNAUTHORIZED` when the row is gone) and `apps/api/src/users/users.controller.ts` with `GET /users/me` using `@CurrentUser()`. T028 passes.

**Checkpoint**: the Phase 0 milestone is met: a user can register and log in, and AC-02.1 to AC-02.10 pass.

---

## Story 3: Enforce roles (P1)

**Goal**: endpoints declare allowed roles; everyone else is refused; nothing is public by accident.

**Independent Test**: the public-route check lists exactly the approved routes; the roles guard refuses disallowed roles (spec US3). The end-to-end admin-only check runs with US4's endpoint (T037).

### Tests (write first)

- [x] T034 [P] [US3] Write `apps/api/test/auth/public-routes.int-spec.ts`: AC-02.13 (research R7). List every route with `DiscoveryService`, call each without a token, and assert that the routes answering anything but 401 are exactly the approved ones: `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /health/live` and `GET /health/ready` (SC-002). Refresh and logout may be missing until US6; T046 removes that allowance.
- [x] T035 [P] [US3] Write `apps/api/src/auth/access/roles.guard.spec.ts`, named with AC-02.11 and AC-02.12: no `@Roles()` → allowed; role not listed → `ForbiddenException` (403 `FORBIDDEN`); role listed → allowed; a role in the request body is ignored (FR-012).

### Implementation

- [x] T036 [US3] Implement `apps/api/src/auth/access/roles.decorator.ts` and `roles.guard.ts`, and register the guard in `auth.module.ts` as a second `APP_GUARD` after `AccessTokenGuard`. T034 and T035 pass.

**Checkpoint**: secure-by-default and role checks are in place; AC-02.13 passes, and AC-02.11/AC-02.12 pass at unit level.

---

## Story 4: Change a role (P2)

**Goal**: an admin sets any user's role, and the platform always keeps an admin.

**Independent Test**: as an admin, promote a customer; try to demote the last admin and see it refused (spec US4).

### Tests (write first; they must fail before T038–T040)

- [x] T037 [P] [US4] Write `apps/api/test/users/role-change.int-spec.ts`: AC-02.11 (with SC-003: every disallowed-role call → 403), AC-02.12, AC-02.14, AC-02.15 (old token keeps `customer`; a new **login** issues `organizer`; the refresh half is added in T043), AC-02.16 (sole admin demotes self → 409 `LAST_ADMIN`; both admins step down in parallel → one 200, one 409, one admin left), AC-02.17, AC-02.28 (a demoted admin with the old token → 403; two admins demote each other in parallel → one 200, one 403). Create the admins directly through the repository, since US5 may not exist yet.

### Implementation

- [x] T038 [US4] Add `changeRole(actorId, userId, role)` to `apps/api/src/users/users.repository.ts` (research R8): in one transaction, take the role-change advisory lock, then read the caller; no longer an admin → `ForbiddenException`; then read the target; unknown → `NotFoundException`; an admin who would lose the role while no other admin exists → `LastAdminException`; else update `users.role` (data-model.md `users.role`), unless it is unchanged. Return the account and its old role.
- [x] T039 [US4] Add `changeRole` to `apps/api/src/users/users.service.ts`: call the repository and, when the role really changed, log `auth.role.changed` with `actorId`, `userId`, `oldRole`, `newRole` through `SecurityEventLogger`.
- [x] T040 [US4] Add `PUT /users/:userId/role` with `@Roles('admin')` to `users.controller.ts`: the path parameter validated as a UUID and the body by a `.strict()` `RoleChangeRequestSchema` in `apps/api/src/users/users.schemas.ts` (contract `RoleChangeRequest`), both through `ZodValidationPipe`, with contract boundary tests in `users.schemas.spec.ts` (every `Role` value accepted, anything else and extra fields rejected; research R6). T037 passes.

**Checkpoint**: AC-02.11, AC-02.12, AC-02.14 to AC-02.17 and AC-02.28 pass (AC-02.15's refresh half after US6).

---

## Story 5: First admin (P2)

**Goal**: the configured initial admin exists after start-up, without ever overwriting an account.

**Independent Test**: start on an empty database with admin settings and log in as admin; restart and see nothing change (spec US5).

### Tests (write first; it must fail before T042)

- [x] T041 [P] [US5] Write `apps/api/test/auth/initial-admin.int-spec.ts`: AC-02.18 and AC-02.19 (second boot with a different password keeps the old one; an existing customer with the configured email stays a customer; no admin is created when the variables are absent). `apps/api/test/auth/initial-admin-database-down.int-spec.ts`: with an unreachable database the API still starts and logs the failure (research R9). `apps/api/test/users/users.repository.int-spec.ts`: parallel `createIfAbsent` calls create one user.

### Implementation

- [x] T042 [US5] Implement `apps/api/src/auth/initial-admin.seeder.ts` (`OnApplicationBootstrap`, research R9) and a `createIfAbsent` method in `users.repository.ts` using `createMany({ data, skipDuplicates: true })`. The seeder normalizes the email with `normalizeEmail` and hashes with `PasswordHasher`, like registration; it logs a failure instead of throwing. Register it in `auth.module.ts`. T041 passes.

**Checkpoint**: AC-02.18 and AC-02.19 pass.

---

## Story 6: Stay logged in and log out (P2)

**Goal**: rotating refresh tokens, reuse detection, the 7-day cap and logout.

**Independent Test**: refresh, reuse the old token and see the session revoked, log out and see refresh refused (spec US6).

### Tests (write first; they must fail before T044–T046)

- [x] T043 [P] [US6] Write `apps/api/test/auth/sessions.int-spec.ts` per the AC → test map: AC-02.20, AC-02.21, AC-02.22, AC-02.23, AC-02.24, AC-02.25 and AC-02.26 (AC-02.20 also checks SC-007: `sessionExpiresAt` is login + 7 days and refreshing never moves it; AC-02.22 moves a session's `expires_at` into the past in the database, sends `abc` as a malformed token (401) and an empty token (400); AC-02.23 also logs in (r0), refreshes (r1), logs out with the used r0 (204) and expects refreshing with r1 to fail with 401, sends a refresh and a logout for one session together, after which no refresh token of that session works, and holds the session lock while a refresh arrives, which must then be refused; AC-02.25 sends 10 parallel refreshes with one token, SC-008). Add the refresh half of AC-02.15 to `apps/api/test/users/role-change.int-spec.ts`.

### Implementation

- [x] T044 [US6] Add to `apps/api/src/auth/sessions/sessions.repository.ts` (research R3; data-model.md `sessions.revoked_at`, `sessions.revoked_reason`, `sessions.expires_at`, `refresh_tokens.used_at`):
  - Both methods take the token and digest it themselves, like `startSession`
  - `rotate(token)`: in one transaction, find the token's session and lock its row with the tagged `SELECT … FOR UPDATE`; if the session is not active, report `inactive` and write nothing; run the conditional update (`used_at IS NULL`); zero rows → revoke the session with `token_reuse` **in the same transaction**, commit, and report `reused`; else insert the successor, read the user's **current** role in the same transaction, and return both with the session and user IDs
  - `revokeByToken(token, reason)`: in one transaction, find the session of the token (used or not), lock its row, and set `revoked_at` and `revoked_reason` only when it is still active; report whether it revoked anything
- [x] T045 [US6] Implement `apps/api/src/auth/sessions/sessions.service.ts`:
  - `refresh`: a value that is not 43 base64url characters is refused before any database read; every failure throws the same 401 `INVALID_REFRESH_TOKEN`; on `reused` (already revoked by the repository) it logs `auth.refresh.reuse_detected`; success signs a new access token with the role that `rotate` returned and returns a `TokenPair` with the unchanged `sessionExpiresAt`
  - `logout`: calls `revokeByToken(token, 'logout')` for any known token, used or not, and logs `auth.logout`; an unknown or malformed token, or a session that is no longer active, logs `auth.logout` with `outcome: no_session`; never throws for a well-formed body
- [x] T046 [US6] Add `.strict()` `RefreshRequestSchema` and `LogoutRequestSchema` to `auth.schemas.ts`, and `POST /auth/refresh` (200, `Cache-Control: no-store`) and `POST /auth/logout` (204), both `@Public()`, to `auth.controller.ts`. Remove the "not built yet" allowance from T034's test. T043 and T034 pass.

**Checkpoint**: every story works; AC-02.1 to AC-02.26 pass.

---

## Final checks

**Purpose**: the cross-story log check, the benchmark, the authenticated contract check, docs and the final gates.

- [ ] T047 [P] Write `apps/api/test/auth/security-events.int-spec.ts`: AC-02.27 (each of the five actions writes exactly one `auth.*` line with `event`, `outcome`, the expected IDs and the request's `correlationId`, and no email, password or token; run the app at `LOG_LEVEL=warn` in a second file, `security-events-log-level.int-spec.ts`, to show one event is still written with its correlation ID), then SC-004 (scan every captured line of the run for the test passwords and every issued token; zero matches).
- [ ] T048 [P] Write `apps/api/test/perf/login.perf-spec.ts`, named with SC-009 (research R13): seed 50 accounts, fire 50 concurrent logins at one app instance, print p50, p95 and max, assert p95 < 1 s. Run `pnpm --filter @stagepass/api test:perf` on a quiet machine and record the machine and the numbers in `specs/002-user-auth/verification.md` (create it). If p95 misses, tune `UV_THREADPOOL_SIZE` before touching the hash parameters, and record what changed.
- [ ] T049 Update `scripts/contract-check.mjs` (research R15): when `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_PASSWORD` are set, log in first and pass `-H "Authorization: Bearer <token>"` to Schemathesis; never print the token. Run `pnpm contract:check` locally against an API started with migrations applied, and confirm no failures.
- [ ] T050 [P] Update `README.md`: the migrate step, the three new variables in the environment-file table, and a short "log in" example pointing to [quickstart.md](quickstart.md).
- [ ] T051 Walk through [quickstart.md](quickstart.md) by hand on a fresh database (this is SC-001's check: register and log in with two requests in under a minute) and fix any gap in the guide or the code.
- [ ] T052 Run every gate locally: `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm contract:check`. Then run the `staff-reviewer` agent and resolve its findings before opening the PR.

---

## Dependencies & Execution Order

### Between stories

- **Groundwork, setup**: needs feature 001 merged and this branch rebased. T002 before anything that imports contract types; T001 before T005 (same file); T006 before T008 and T010; T010 before T011 (both edit `correlation-id.int-spec.ts`) and T020.
- **Groundwork, shared building blocks**: needs the setup. Blocks every story. T012 before T014 and T020 (they throw problem exceptions); T019 before T020; T021 needs T006.
- **Story 1**: needs the groundwork.
- **Story 2**: needs the groundwork. Its tests create accounts through `test/support/accounts.ts`, which calls the register endpoint, so in practice US1 lands first.
- **Story 3**: needs the groundwork; its public-route test grows as US2 and US6 add routes.
- **Story 4**: needs US2 (login for tokens) and US3 (`@Roles`).
- **Story 5**: needs US1 (`RegistrationService` normalization is shared) and US2 (the test logs in).
- **Story 6**: needs US2 (`startSession`). Adds the refresh half of AC-02.15 to US4's test.
- **Final checks**: need every story.

### Within each story

- Tests first; they fail for the right reason before implementation starts.
- Schemas and repositories before services; services before controllers.
- The story's checkpoint passes before the next story starts.

### Parallel opportunities

- Setup: T003 runs alongside T001/T002; T009 alongside T008; T010 alongside T008/T009.
- Shared building blocks: T011, T014, T015, T016, T017, T018 and T019 touch separate files and can run together once T012's exception classes exist (T014 and T015 only need the classes).
- Each story's test tasks are [P] with each other and with that story's first schema or utility task.
- US4 and US5 can run in parallel once US2 and US3 are done; US6 can run in parallel with both.
- Final checks: T047, T048 and T050 run together.

---

## Parallel example: Story 2

```text
# Tests first, together:
T026 apps/api/test/auth/login.int-spec.ts
T027 apps/api/test/auth/access-token.int-spec.ts
T028 apps/api/test/users/current-user.int-spec.ts
# Alongside them, the independent utility:
T029 apps/api/src/auth/sessions/refresh-token.ts (+ spec)
# Then in order:
T030 sessions.repository.ts → T031 login.service.ts → T032 POST /auth/login → T033 GET /users/me
```

---

## Implementation Strategy

Work through the stories in order, and stop for review after each one. After Story 2, validate the MVP: a user can register and log in, which is the Phase 0 milestone (quickstart steps 1–3). Open the PR after the final checks.

Commits follow ADR 0003: one focused commit per story or small group of stories, with follow-ups amended into their part's commit.

---

## Notes

- Every test name starts with its AC or SC code (TS-TEST-001); config tests use FR codes.
- Concurrency tests (T022's SC-005 case, T037's admin race, T043's AC-02.25) run against real Postgres with real parallel HTTP requests; never mock the database (Principle III).
- A task that finds the design wrong stops and updates the spec, plan or contract first (behaviour change = spec change first).
