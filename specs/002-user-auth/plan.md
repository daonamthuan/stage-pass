# Implementation Plan: User Authentication and Roles

**Branch**: `feature/002` (documents), `feature/002-impl` (code) | **Date**: 2026-12-13 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/002-user-auth/spec.md`

## Summary

Add accounts, login and role-based access to the NestJS API from feature 001, as the last Phase 0 feature (milestone: "a user can log in"):

- registration (customer role only), login with argon2id-hashed passwords, and the caller's own account
- 15-minute JWT access tokens verified by a global, secure-by-default guard, with `@Public()` and `@Roles()` for exceptions
- sessions with single-use, rotating refresh tokens (digest only), reuse detection that revokes the session, logout, and a 7-day cap
- admin role changes that can never remove the last admin, and an initial admin seeded from configuration
- the API's error format (RFC 9457 problem details), which feature 001 did not define
- one structured security log event per login, failed login, reuse, role change and logout

Every AC is proven by an integration test against real Postgres, named with its code. Details are in [research.md](research.md); decisions are recorded in [ADR 0004](../../docs/adr/0004-authentication-tokens-and-password-hashing.md) and [ADR 0005](../../docs/adr/0005-problem-details-error-format.md).

## Technical Context

**Language/Version**: TypeScript 6.0 on Node.js 26 LTS (as feature 001)

**Primary Dependencies**:

- existing: NestJS 12, Prisma 7 (`@prisma/adapter-pg`), Zod 4, `nestjs-pino`, `openapi-typescript` 7
- new supporting libraries: `@nestjs/jwt` (JWT for NestJS, research R2), `argon2` (argon2id, delegated by SEC-DATA-001, research R1), `express` (already used by `@nestjs/platform-express`; direct for its JSON parser, research R5)

**Storage**: PostgreSQL 18. New tables `users`, `sessions`, `refresh_tokens` and the project's first Prisma migration ([data-model.md](data-model.md)).

**Testing**: Jest 30, Supertest 7, Testcontainers 12 (real Postgres for every integration and concurrency test), Schemathesis 4 contract check with an authenticated run (research R15).

**Target Platform**: Linux containers in CI and on servers; contributors on Windows, macOS or Linux with Docker.

**Project Type**: Web service (`apps/api`) in the existing monorepo. No web app changes.

**Performance Goals**:

- SC-009: login p95 under 1 s with 50 concurrent logins on one API instance (research R13)
- protected requests add no database read for authentication (research R2)

**Constraints**:

- No Redis, BullMQ or k6 before Phase 2 (Principle V): no rate limiting (Complexity Tracking), no session purge job, no k6 measurement.
- Access-token lifetime 15 minutes and session cap 7 days are fixed by the spec.
- Secrets only in environment variables; `.env.example` gets placeholders (SEC-SECRET-001).

**Scale/Scope**:

- 6 new HTTP operations, 3 tables, 2 global guards, 1 global exception filter
- 28 ACs (AC-02.1 to AC-02.28), 24 FRs, 9 SCs

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-check after Phase 1 design._

| Principle / gate                      | Pre-research | Post-design | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------- | ------------ | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I. Spec is the source of truth        | ✅           | ✅          | Spec clarified with 0 open markers. Two spec statements are corrected by this plan before merge (see "Spec alignment"). Implementation starts only after spec, plan and tasks are merged, and after feature 001 is merged (this branch builds on its API).                                                                                                                                                                                                                                                                                                                   |
| II. Contract-first                    | ✅           | ✅          | All 6 operations, the `bearerAuth` scheme, global `security`, and the `Problem` schema with shared error responses are defined in [contracts/openapi.yaml](contracts/openapi.yaml), reviewed and merged with this plan. Because CI checks the running API against `packages/contracts/openapi.yaml`, the shared file takes these changes in the implementation PR's first task (T002), before any code (CLAUDE.md, Paths). Request schemas are tied to generated types with `satisfies` (R6). The contract check runs authenticated (R15). No events, so no AsyncAPI change. |
| III. Every AC is tested               | ✅           | ✅          | Every AC maps to an integration test against Testcontainers Postgres (AC → test map). Concurrency ACs (AC-02.2/SC-005, AC-02.25) and the last-admin race use real parallel requests, never mocks.                                                                                                                                                                                                                                                                                                                                                                            |
| IV. Correctness before performance    | ✅           | ✅          | No booking logic. Uniqueness, rotation and the last-admin rule rely on database guarantees (unique index, conditional update, locks), not on in-process checks.                                                                                                                                                                                                                                                                                                                                                                                                              |
| V. Evolve in stages; listed tech only | ✅           | ✅          | Stage A, Postgres only. JWT is mandated by the constitution; `@nestjs/jwt` integrates it with NestJS. `argon2` fills the algorithm choice SEC-DATA-001 delegates to this plan (ADR 0004). Rate limiting, purge jobs and k6 wait for Phase 2.                                                                                                                                                                                                                                                                                                                                 |
| VI. Explicit state machines           | ✅           | ✅          | Sessions have a small derived lifecycle (active → revoked / expired), documented in data-model.md and covered by AC-02.20–AC-02.23. Orders, seats and payments are untouched.                                                                                                                                                                                                                                                                                                                                                                                                |
| VII. Reliable messaging               | ✅           | ✅          | No messaging.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| VIII. Observability is part of done   | ⚠️           | ⚠️          | Security events as structured logs with the correlation ID (FR-024, AC-02.27); error bodies carry the correlation ID (ADR 0005). **Deviation**: traces and metrics arrive in Phase 6 (Complexity Tracking), as in feature 001.                                                                                                                                                                                                                                                                                                                                               |
| IX. Simplicity and scope              | ✅           | ✅          | No Passport, no class-validator, no audit table, no account listing, no password reset (spec Assumptions). Lifetimes are constants, not settings.                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Security and configuration            | ⚠️           | ⚠️          | JWT + server-side roles as required; secrets only in env, validated at start-up. **Deviation**: SEC-API-001 rate limiting on public endpoints is deferred to Phase 2 (Complexity Tracking).                                                                                                                                                                                                                                                                                                                                                                                  |
| Quality gates and Definition of Done  | ✅           | ✅          | ADRs 0004 and 0005 written; SEC-DATA-001 updated to name argon2id. The CI `contract` job gains the new env vars and a migration step; integration tests migrate their own containers. `verification.md` records the SC-009 measurement, which runs outside the CI gate (`pnpm test:perf`).                                                                                                                                                                                                                                                                                   |

**Result**: PASS, with two justified deviations (Principle VIII and SEC-API-001, see Complexity Tracking).

## Spec alignment

Planning found two spec statements that do not match the design or the code base. Both are corrected in `spec.md` as part of this plan (behaviour change = spec change first):

1. **Error format** (Assumptions): the spec said the standard error format "comes from feature 001". Feature 001 defines none; this feature introduces it (research R5, ADR 0005).
2. **Deleted accounts** (Edge Cases): the spec said a valid token for a deleted account is refused. With stateless access tokens (research R2), endpoints that load the caller's account refuse it (401); other endpoints accept the token until it expires, at most 15 minutes, the same window the spec already accepts for role changes and logout. Account deletion is out of scope, so this affects only future features.

## AC → test map

Test types follow [TS-TEST-002](../../docs/coding-standards.md#ts-test-002-four-test-types). Integration tests live in `apps/api/test/auth/` and `apps/api/test/users/`; every test name starts with its AC or SC code.

| AC       | Type               | Where                                                                                 | What the test does                                                                                                                                                                                                                                                                                                           |
| -------- | ------------------ | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-02.1  | Integration        | `test/auth/register.int-spec.ts`, `test/database/stalled-database.int-spec.ts`        | Register → 201 `{ id, email, role: customer }`; body has no password, hash or token; DB row exists with role customer and no session; a registration is still saved after the database froze during another transaction                                                                                                      |
| AC-02.2  | Integration        | `test/auth/register.int-spec.ts`                                                      | Second registration with `" Ana@Example.com "` (padded, mixed case) → 409 `EMAIL_ALREADY_REGISTERED`; one row. Concurrency: 20 parallel registrations of one email → exactly one 201, 19 × 409 (SC-005)                                                                                                                      |
| AC-02.3  | Integration + unit | `test/auth/register.int-spec.ts`, `src/common/validation/zod-validation.pipe.spec.ts` | Bad email, 7- and 129-character passwords, missing fields, 10,000-character password → 400 `VALIDATION_FAILED` naming each field; no row; hasher never called                                                                                                                                                                |
| AC-02.4  | Integration        | `test/auth/register.int-spec.ts`                                                      | Body with `role: admin` → 400 naming `role`; no row                                                                                                                                                                                                                                                                          |
| AC-02.5  | Integration        | `test/auth/register.int-spec.ts`                                                      | Two accounts, same password → stored hashes differ, both start with `$argon2id$`, neither contains the password; captured logs contain no password. A database error that quotes the row puts neither the email nor the hash in the logs                                                                                     |
| AC-02.6  | Integration        | `test/auth/login.int-spec.ts`                                                         | Login with upper-case email → 200 token pair; `accessTokenExpiresAt` = now + 15 min (±5 s); token claims `sub`, `role`, `sid`; `Cache-Control: no-store`; a password with accents matches in composed and decomposed form                                                                                                    |
| AC-02.7  | Integration        | `test/auth/login.int-spec.ts`                                                         | Wrong password and unknown email → identical status and body apart from `correlationId` (SC-006)                                                                                                                                                                                                                             |
| AC-02.8  | Integration        | `test/users/current-user.int-spec.ts`                                                 | `GET /users/me` with a valid token → own `{ id, email, role }`; token of a deleted row → 401                                                                                                                                                                                                                                 |
| AC-02.9  | Integration        | `test/auth/access-token.int-spec.ts`                                                  | No header, `Bearer abc`, flipped signature byte, `alg: none`, wrong issuer, expired token (fake clock on the signer) → 401 `UNAUTHORIZED` with `WWW-Authenticate: Bearer`                                                                                                                                                    |
| AC-02.10 | Integration        | `test/auth/access-token.int-spec.ts`                                                  | Health checks answer without a token                                                                                                                                                                                                                                                                                         |
| AC-02.11 | Integration + unit | `test/users/role-change.int-spec.ts`, `src/auth/access/roles.guard.spec.ts`           | Customer and organizer tokens on the admin-only role change → 403 `FORBIDDEN`; role unchanged (SC-003). Unit: a listed role is required, and a role in the body is ignored                                                                                                                                                   |
| AC-02.12 | Integration + unit | `test/users/role-change.int-spec.ts`, `src/auth/access/roles.guard.spec.ts`           | Admin token → allowed (200). Unit: a listed role and a handler without `@Roles()` are allowed                                                                                                                                                                                                                                |
| AC-02.13 | Integration        | `test/auth/public-routes.int-spec.ts`                                                 | `DiscoveryService` lists all routes; called without a token, exactly the approved ones answer anything but 401 (SC-002)                                                                                                                                                                                                      |
| AC-02.14 | Integration        | `test/users/role-change.int-spec.ts`                                                  | Admin promotes a customer → 200 `role: organizer`; DB updated                                                                                                                                                                                                                                                                |
| AC-02.15 | Integration        | `test/users/role-change.int-spec.ts`                                                  | Old access token still carries `customer`; a refresh and a new login both issue `organizer`                                                                                                                                                                                                                                  |
| AC-02.16 | Integration        | `test/users/role-change.int-spec.ts`                                                  | Sole admin demotes self → 409 `LAST_ADMIN`. Race: both admins step down in parallel → one 200, one 409, one admin left                                                                                                                                                                                                       |
| AC-02.17 | Integration        | `test/users/role-change.int-spec.ts`                                                  | Unknown UUID → 404 `NOT_FOUND`; `role: superuser` and a non-UUID id → 400 `VALIDATION_FAILED`; nothing changes                                                                                                                                                                                                               |
| AC-02.18 | Integration        | `test/auth/initial-admin.int-spec.ts`                                                 | Empty DB + configured admin → app boot creates one admin who can log in                                                                                                                                                                                                                                                      |
| AC-02.19 | Integration        | `test/auth/initial-admin.int-spec.ts`                                                 | Second boot with another password → one row, old password works, role unchanged; existing customer with that email stays customer                                                                                                                                                                                            |
| AC-02.20 | Integration        | `test/auth/sessions.int-spec.ts`, `test/database/stalled-database.int-spec.ts`        | Refresh → new pair with current role; old refresh token now refused; `sessionExpiresAt` = login + 7 days and unchanged by refreshing (SC-007); a refresh that fails on the server, also after waiting too long for a lock, keeps its token                                                                                   |
| AC-02.21 | Integration        | `test/auth/sessions.int-spec.ts`                                                      | Reuse old token → 401 `INVALID_REFRESH_TOKEN`; the newest token of that session is refused too; session `revoked_reason = token_reuse`                                                                                                                                                                                       |
| AC-02.22 | Integration        | `test/auth/sessions.int-spec.ts`                                                      | Malformed (a short non-token string such as `abc`), unknown, revoked, and expired session (row's `expires_at` moved into the past) → 401 `INVALID_REFRESH_TOKEN`, identical bodies apart from `correlationId`; an empty or 129-character token → 400 `VALIDATION_FAILED`                                                     |
| AC-02.23 | Integration        | `test/auth/sessions.int-spec.ts`                                                      | Logout → 204, session revoked, refresh refused; second logout → 204; logout with an unknown token → 204; log in (r0), refresh (r1), log out with r0 → 204, then refreshing with r1 → 401; a refresh and a logout for one session sent together leave no usable refresh token; existing access token still works until expiry |
| AC-02.24 | Integration        | `test/auth/sessions.int-spec.ts`                                                      | Two sessions; logout of one; the other still refreshes                                                                                                                                                                                                                                                                       |
| AC-02.25 | Integration        | `test/auth/sessions.int-spec.ts`                                                      | 10 parallel refreshes with one token → exactly one 200, the rest 401, session revoked (SC-008)                                                                                                                                                                                                                               |
| AC-02.26 | Integration + unit | `test/auth/sessions.int-spec.ts`, `src/auth/sessions/refresh-token.spec.ts`           | DB holds only 64-hex digests; no stored value equals an issued token                                                                                                                                                                                                                                                         |
| AC-02.27 | Integration        | `test/auth/security-events.int-spec.ts`                                               | Each of the five actions writes exactly one `auth.*` line with `event`, `outcome`, IDs and `correlationId`, and no email, password or token                                                                                                                                                                                  |
| AC-02.28 | Integration        | `test/users/role-change.int-spec.ts`                                                  | Demoted admin with the old token → 403 for their own and for any other account; two admins demote each other in parallel → one 200, one 403, one admin left                                                                                                                                                                  |

Success criteria without their own AC:

- **SC-001**: covered by the quickstart walk-through (manual, two requests; tasks T051).
- **SC-004**: `test/auth/security-events.int-spec.ts` ends by scanning every captured log line of the run for the test passwords and issued tokens.
- **SC-009**: `test/perf/login.perf-spec.ts`, run alone with `pnpm test:perf`: 50 concurrent logins, p95 < 1 s. It is not part of `pnpm test` or the CI gate, because on shared 2-vCPU runners with parallel Jest workers the result would depend on neighbouring suites rather than on the code. It is run before merge on a quiet machine and the numbers (machine, p50, p95, max) go into `verification.md` (research R13).

Every integration test file gets its own Postgres container with the migrations applied, through `test/support/database.ts` (research R11).

Unit tests also cover: email normalization and password-length counting (`src/users/email.spec.ts`, `src/auth/password-policy.spec.ts`), the problem-details filter mapping including malformed JSON and oversized bodies (`src/common/errors/problem-details.filter.spec.ts`), the contract boundaries of every request schema (`src/auth/auth.schemas.spec.ts`, `src/users/users.schemas.spec.ts`, research R6), the token service claims (`src/auth/tokens/access-token.service.spec.ts`) the fields a logged error keeps (`src/logging/error-serializer.spec.ts`, labelled FR-005) and the new env rules (`src/config/env.schema.spec.ts`, labelled FR-009 and FR-016).

## Project Structure

### Documentation (this feature)

```text
specs/002-user-auth/
├── spec.md
├── plan.md              # this file
├── research.md          # decisions R1–R15
├── data-model.md        # tables, session states, token claims, error codes
├── quickstart.md        # manual validation guide
├── contracts/
│   └── openapi.yaml     # the reviewed contract; copied to packages/contracts/openapi.yaml by T002
├── checklists/
│   └── requirements.md
├── verification.md      # created during implementation (SC-009 numbers)
└── tasks.md             # /speckit-tasks
docs/adr/
├── 0004-authentication-tokens-and-password-hashing.md
└── 0005-problem-details-error-format.md
```

### Source Code (repository root)

New and changed files only; the rest is feature 001.

```text
packages/contracts/openapi.yaml            # replaced by specs/002-user-auth/contracts/openapi.yaml (T002)
apps/api/
├── .env.example                           # + JWT_ACCESS_SECRET, INITIAL_ADMIN_EMAIL, INITIAL_ADMIN_PASSWORD
├── prisma/
│   ├── schema.prisma                      # User, Session, RefreshToken, Role, SessionRevokedReason
│   └── migrations/<timestamp>_auth/       # first migration
├── package.json                           # + test:perf script; argon2, @nestjs/jwt, express
├── jest.config.ts                         # + perf project, excluded from `test`
├── src/
│   ├── main.ts                            # + shared app options, bodyParser off (research R5); no X-Powered-By
│   ├── app.module.ts                      # + UsersModule, AuthModule, SecurityEventsModule, BodyParsingModule; ProblemDetailsFilter as APP_FILTER
│   ├── config/env.schema.ts               # + the three variables; reuses the registration rules (research R10)
│   ├── logging/                           # + redact paths, error serializer (research R12)
│   ├── database/prisma.service.ts         # + server-side timeouts (research R3)
│   ├── health/health.controller.ts        # @Public(); readiness sets 503 without throwing (research R5)
│   ├── common/
│   │   ├── clock.ts                       # injectable clock, so tests control token expiry
│   │   ├── errors/                        # Problem type, ProblemException + subclasses, ProblemDetailsFilter
│   │   ├── http/                          # BodyParsingModule (JSON after the logger), app options (research R5)
│   │   ├── validation/                    # ZodValidationPipe
│   │   └── security-events/               # SecurityEventsModule + SecurityEventLogger (research R12)
│   ├── users/                             # UsersModule: user data and role management
│   │   ├── users.module.ts
│   │   ├── users.repository.ts            # Prisma access for users (create, find, role change with the last-admin rule)
│   │   ├── users.service.ts               # current user, change role (event)
│   │   ├── users.controller.ts            # GET /users/me, PUT /users/:userId/role
│   │   ├── users.schemas.ts               # RoleChangeRequestSchema, userId parameter
│   │   ├── email.ts                       # normalizeEmail, isEmailAddress, maximum length
│   │   ├── user-account.ts                # maps a row to the contract's UserAccount
│   │   └── role.ts                        # Role type from the contract
│   └── auth/                              # AuthModule: authentication and sessions
│       ├── auth.module.ts                 # registers the global guards
│       ├── auth.controller.ts             # POST /auth/register, login, refresh, logout
│       ├── auth.schemas.ts                # Register/Login/Refresh/Logout request schemas (research R6)
│       ├── registration.service.ts        # creates an account with a hashed password (used by the seeder too)
│       ├── initial-admin.seeder.ts        # OnApplicationBootstrap (research R9)
│       ├── login.service.ts               # credentials check, dummy hash, session start
│       ├── password-hasher.ts             # argon2id wrapper (research R1)
│       ├── password-policy.ts             # 8–128 code points
│       ├── tokens/access-token.service.ts # sign / verify JWT (research R2)
│       ├── tokens/token-pair.ts           # builds the TokenPair response for login and refresh
│       ├── sessions/                      # sessions.service.ts, sessions.repository.ts, refresh-token.ts
│       └── access/                        # public.decorator, roles.decorator, current-user.decorator,
│                                          # access-token.guard, roles.guard, AuthenticatedUser (research R7)
└── test/
    ├── support/
    │   ├── database.ts                    # start a Postgres container and apply the migrations (research R11)
    │   ├── app.ts                         # Nest app from AppModule with test config and log capture
    │   ├── log-capture.ts                 # read and filter captured log lines
    │   ├── accounts.ts                    # register, log in and token helpers
    │   └── docker.ts                      # pause and unpause a container
    ├── health.int-spec.ts                 # feature 001: + test JWT_ACCESS_SECRET (tasks T010); FR-008 tests the client-side limit alone
    ├── database/stalled-database.int-spec.ts # a stalled transaction never costs a later write (research R3)
    ├── correlation-id.int-spec.ts         # feature 001: + test JWT_ACCESS_SECRET (tasks T010), refused bodies (T011)
    ├── correlation-id-log-level.int-spec.ts # feature 001's LOG_LEVEL=warn case, in its own file (tasks T010)
    ├── auth/*.int-spec.ts                 # see AC → test map
    ├── users/*.int-spec.ts
    └── perf/login.perf-spec.ts            # SC-009, run by `pnpm test:perf` only (research R13)
tests/repo/contract.check.ts               # feature 001: + JWT_ACCESS_SECRET and migrate deploy before the API starts (tasks T010)
.github/workflows/ci.yml                   # contract job: env vars, migrate deploy (integration tests configure themselves)
scripts/contract-check.mjs                 # log in as initial admin, pass the bearer token (research R15)
docs/coding-standards.md                   # SEC-DATA-001 names argon2id (ADR 0004)
README.md                                  # migrate step, new env vars
```

**Structure Decision**: two modules with one-way dependencies, so each can later move into its own service without untangling:

- `UsersModule` owns the `users` table and role management. It depends on nothing in `auth/` except the decorators in `auth/access/`, which are metadata only and import just the `Role` type.
- `AuthModule` owns credentials, tokens and sessions, including the initial-admin seeder (it creates credentials, so it reuses `normalizeEmail` and `PasswordHasher`). It imports `UsersModule` for user data, and registers the global guards.
- `common/` holds the cross-cutting error format, validation pipe and `SecurityEventsModule`, which both feature modules import to write security events (`auth.role.changed` comes from `UsersModule`, the others from `AuthModule`). It depends on no feature module.

Dependency direction: `auth` → `users` → `common`, and `auth` → `common`. Nothing points back, so there is no cycle. One exception at file level: `config/env.schema.ts` reuses two pure rule files, `auth/password-policy.ts` and `users/email.ts`, so the initial admin follows the registration rules (research R10). Neither file imports anything from the app.

Business logic stays in services; controllers only validate, call one service method and map the result (CLEAN-SRP).

## Complexity Tracking

| Violation                                                                                                               | Why Needed                                                                                                                                                                         | Simpler Alternative Rejected Because                                                                                                                                                                                                                                                                                                                 |
| ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Principle VIII: no traces or metrics for the auth paths, only structured logs and security events with a correlation ID | The roadmap (a constitution companion document, which holds the detail) schedules OpenTelemetry, Prometheus and Grafana for Phase 6; feature 001 records the same deviation        | Adding them now would bring in technology ahead of its phase (Principle V). Phase 6 must add login, refresh and role-change spans and metrics (for example login latency and refresh-reuse counts).                                                                                                                                                  |
| SEC-API-001: no rate limiting on the public auth endpoints                                                              | SEC-API-001 prescribes rate limiting through Redis, and Redis is a Phase 2 technology (Principle V, roadmap Phase 2 "rate limiting"). The spec defers it explicitly (Assumptions). | In-memory throttling (`@nestjs/throttler`) adds a technology outside the tech stack, does not work across instances, and would be replaced in Phase 2. Mitigations now: argon2id cost, identical failure responses, no public deployment in Phase 0. Phase 2's rate-limiting feature must cover `/auth/login`, `/auth/register` and `/auth/refresh`. |
