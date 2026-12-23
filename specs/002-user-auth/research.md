# Research: User Authentication and Roles

**Feature**: [spec.md](spec.md) · **Plan**: [plan.md](plan.md)

Each decision lists what was chosen, why, and what was rejected. Every technology used is listed in [tech-stack §1.1](../tech-stack.md#11-confirmed) or is a _supporting library_: one that integrates a listed technology or fills a choice that the constitution or coding standards delegate to this plan, and adds no new capability.

## R1. Password hashing (FR-004, AC-02.5, SC-009) — choice delegated by SEC-DATA-001

- **Decision**: **argon2id** through the `argon2` npm package (_supporting library_; SEC-DATA-001 delegates the algorithm to this plan). Parameters from the OWASP Password Storage Cheat Sheet minimum: memory 19 MiB (`memoryCost: 19456`), 2 iterations (`timeCost: 2`), parallelism 1, 16-byte random salt, 32-byte hash. The hash is stored in PHC string format (`$argon2id$v=19$m=19456,t=2,p=1$…`), so the parameters travel with each hash and can be raised later without a schema change. Recorded in [ADR 0004](../../docs/adr/0004-authentication-tokens-and-password-hashing.md).
- **Rationale**: argon2id is OWASP's first choice and is memory-hard. At 19 MiB, 50 concurrent hashes need about 1 GB at most, and in practice only as many run at once as there are libuv threads (4 by default), so memory stays under 100 MB. One hash takes roughly 20–50 ms on current CPUs, so 50 concurrent logins on 4 threads finish in about 13 rounds, well inside SC-009's 1 s p95. The final checks measure this (R13) and tunes `UV_THREADPOOL_SIZE` only if the measurement misses the target.
- **Alternatives**: **bcrypt** truncates input at 72 bytes, but FR-003 allows 128 characters; pre-hashing to work around that adds a footgun. **scrypt** from `node:crypto` needs no dependency, but OWASP's parameters (N=2^17) use 128 MiB per hash, too heavy for 50 concurrent logins on one instance. **`@node-rs/argon2`** is the fallback if `argon2`'s prebuilt binaries fail on Node 26 for Windows or Linux (checked in T001: `argon2` 0.45.3 hashes and verifies on Node 26 on Windows x64 and Linux x64 from its prebuilt binaries, so its install script stays denied in `pnpm-workspace.yaml` and the fallback is not needed).

## R2. Access tokens (FR-006, FR-009, FR-010–FR-012, AC-02.6, AC-02.9)

- **Decision**: JWT (mandated by the constitution's Security and Configuration section), signed with **HS256** through `@nestjs/jwt` (_supporting library_ for NestJS). Lifetime 15 minutes. Claims: `sub` (user ID), `role`, `sid` (session ID), `iat`, `exp`, `iss: "stagepass-api"`, `aud: "stagepass-api"`. Verification pins `algorithms: ['HS256']`, the issuer and the audience, so `alg: none` and algorithm-confusion tokens are refused. The secret comes from `JWT_ACCESS_SECRET` (at least 32 characters, validated at start-up, R10). Clients send `Authorization: Bearer <token>`; failures answer 401 with `WWW-Authenticate: Bearer` (RFC 6750).
- **Caching**: responses that carry tokens (login, refresh) send `Cache-Control: no-store`, as RFC 6749 §5.1 requires of token responses.
- **Stateless verification**: the guard checks the signature and claims only; it does not load the account. An access token therefore stays usable until it expires (at most 15 minutes) even if its session is revoked or its account is gone. The current-user endpoint, which returns the caller's own account, loads it and answers 401 when it no longer exists. Role change is the one operation that also checks the caller's **stored** role (R8, AC-02.28): its effect outlives the token, so a demoted admin could otherwise use an old token to become an admin again for good. This matches AC-02.15 and AC-02.23, which already accept a 15-minute window; the spec's edge case about deleted accounts is narrowed to match (see plan, "Spec alignment").
- **Rationale**: one signature check per request keeps the booking path free of an extra database read (NFR-02 later). HS256 is enough while one service both signs and verifies; Phase 3's split can move to an asymmetric key so services verify without the signing secret.
- **Alternatives**: **Passport** (`@nestjs/passport`, `passport-jwt`): two more libraries and a strategy abstraction for what one guard does in a few lines (CLEAN-KISS). **A database or cache lookup per request** to honour revocation immediately: costs a read on every request; revisit with Redis in Phase 2 if needed. **RS256 now**: key-pair management with only one service (Principle IX).

## R3. Refresh tokens, rotation and reuse detection (FR-017–FR-021, AC-02.20–AC-02.26)

- **Decision**:
  - A refresh token is 32 random bytes from `crypto.randomBytes`, base64url-encoded (43 characters), opaque to clients.
  - The server stores only its **SHA-256 digest** (R3 needs no slow hash: 256 bits of randomness cannot be guessed, unlike a password).
  - Two tables (data-model.md): `sessions` (one per login, with `expires_at` = login + 7 days and `revoked_at`) and `refresh_tokens` (one row per token ever issued, with `used_at`).
  - A presented value that is not 43 base64url characters cannot be a token the server issued. It is **malformed** and refused with 401 `INVALID_REFRESH_TOKEN` without a database read. Values the request schema rejects (missing, not a string, empty, over 128 characters) get 400 `VALIDATION_FAILED` instead (AC-02.22, contract `RefreshToken`).
  - **Rotation** happens in one transaction that first finds the token's session and **locks the session row** (`` $queryRaw`SELECT … FROM sessions WHERE id = ${sessionId} FOR UPDATE` ``, SEC-DB-001). The session must be neither revoked nor past `expires_at`; otherwise the refresh is refused and nothing is written. Then `UPDATE refresh_tokens SET used_at = now() WHERE token_digest = $1 AND used_at IS NULL` on the presented token, and the successor is inserted for the same session.
  - If that update changes **no row**, the token was already used: that is **reuse**. The session is revoked (`revoked_reason = 'token_reuse'`) **in the same transaction**, and the transaction commits with the revocation before the caller gets 401 `INVALID_REFRESH_TOKEN`, so no crash between detection and revocation can leave the session active. The `auth.refresh.reuse_detected` event is logged after the commit.
  - Every refusal (unknown, malformed, used, revoked session, expired session) uses one response, so nothing about the session leaks.
- **Concurrency (AC-02.25, refresh against logout)**: every operation that changes a session's tokens or state takes the session-row lock first, so they serialize per session. Two refreshes with the same token: the second waits, then finds `used_at` set and takes the reuse path, so exactly one succeeds. A refresh and a logout: if the logout locks first, the refresh then sees a revoked session; if the refresh locks first, the logout waits and then revokes the session, so the successor is refused on its first use (its access token keeps the accepted 15-minute window). Without the lock, a refresh could read an active session, a logout commit in between, and the refresh still issue a successor. Tested with real Postgres (Principle III).
- **Logout (FR-020)**: `POST /auth/logout` looks up the presented token, **used or not**, because every token the session issued still identifies it. In one transaction it locks the session row and sets `revoked_at` (`revoked_reason = 'logout'`) if the session is still active. It always answers 204, including for unknown, malformed or already revoked tokens, so it reveals nothing (AC-02.23). Other sessions of the same user are untouched (AC-02.24).
- **Rationale**: one row per issued token makes reuse detectable without keeping a list inside the session row, and the digest column's unique index makes lookup a single index hit.
- **Alternatives**: **Refresh tokens as JWTs**: they still need server state for rotation and revocation, so signing adds nothing. **One token column on the session** (overwrite on rotation): reuse of an old token then looks like an unknown token, and AC-02.21 can't be met. **Sliding 7-day sessions**: a stolen refresh token could keep a session alive forever (spec Assumptions).

## R4. Lifetimes and clean-up

- **Decision**: `ACCESS_TOKEN_TTL = 15 min` and `SESSION_MAX_AGE = 7 days` are code constants in the auth module, not configuration, because the spec fixes them (CLEAN-YAGNI). Expired and revoked sessions and their tokens stay in the database in this feature. A periodic purge arrives with BullMQ in Phase 2 (tech-stack §1.2); at Phase 0–1 volumes the rows are negligible.
- **Alternatives**: a purge on each login (extra write on the hot path), or a cron container (new infrastructure before its phase, Principle V).

## R5. API error format (spec Assumptions, all error ACs) — new in this feature

- **Decision**: every 4xx and 5xx response is an **RFC 9457 problem details** object with content type `application/problem+json`: `status`, `title`, `code` (stable upper-case code such as `VALIDATION_FAILED`, `LAST_ADMIN`), optional `detail`, `correlationId` (same as the `X-Correlation-Id` header) and, for validation failures only, `errors: [{ field, message }]`. Contract schema `Problem`. Recorded in [ADR 0005](../../docs/adr/0005-problem-details-error-format.md).
  - One global `ProblemDetailsFilter`, registered as `APP_FILTER` in `AppModule` (not in `main.ts`), writes every error. Test apps built from `AppModule` therefore get exactly the production behaviour. Application code throws a `ProblemException` (or a subclass per code); Nest's built-in `HttpException`s are mapped too (unknown route → 404 `NOT_FOUND`).
  - Errors from Express's JSON body parser reach the filter already wrapped: NestJS 12.6's Express adapter (`mapException`) turns invalid JSON into a `BadRequestException` and other 4xx `http-errors` (such as body too large) into an `HttpException`, keeping the original error only in `cause` (checked in `@nestjs/platform-express` 12.6.3). The filter therefore reads `exception.cause.type`: `entity.parse.failed` → 400 `VALIDATION_FAILED` with one `errors` entry whose `field` is empty; `entity.too.large` → 413 `PAYLOAD_TOO_LARGE`.
  - **JSON bodies are parsed after the logger** (found in T002). Nest registers its default body parser before any module middleware, `nestjs-pino`'s included. A request refused by the parser (400 invalid JSON, 413 too large, 415 unsupported charset) therefore gets no `X-Correlation-Id` header and no request log line. That breaks the contract's required header and AC-01.8, and leaves the filter no ID to report. The app is created with `bodyParser: false`, and a `BodyParsingModule` in `common/http/` applies `express.json()` to every route instead. `express` becomes a direct dependency, at the major `@nestjs/platform-express` uses. The options object is exported and shared by `main.ts` and the test apps, so both parse alike. Only JSON is parsed: no operation accepts form data. Checked with a throwaway script on NestJS 12.6: 400, 413 and 415 all return the caller's ID and write one request line.
    - **Known limit**: a URL with invalid percent-encoding (`/%FF`) is refused by Express's router before any middleware runs. The filter gives that 400 its correlation ID, but it has no request log line.
    - **Alternatives**: **generating an ID in the filter** fixes the header but not the missing log line. **`app.use()` in `main.ts`** runs before Nest's parser, but test apps built from `AppModule` would not get it.
  - Any other `HttpException` maps by status: 400 → `VALIDATION_FAILED`, 401 → `UNAUTHORIZED`, 403 → `FORBIDDEN`, 404 → `NOT_FOUND`, 413 → `PAYLOAD_TOO_LARGE`, any other 4xx → `REQUEST_REJECTED`. Anything that is not an `HttpException`, and any 5xx, becomes 500 `INTERNAL_ERROR` with no `detail`, and the error is logged with its stack.
  - The contract documents these: every operation with a body lists 413 and 415, and every feature 002 operation lists 500 (contract `PayloadTooLarge`, `UnsupportedMediaType`, `InternalError`). No operation has a `default` response (R15).
  - The readiness check keeps its own contract (`ReadinessResponse` with 503). It changes from throwing an `HttpException` to setting the status with `@Res({ passthrough: true })`, so the filter only ever sees real errors.
- **Codes in this feature**: `VALIDATION_FAILED` (400), `UNAUTHORIZED`, `INVALID_CREDENTIALS`, `INVALID_REFRESH_TOKEN` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `EMAIL_ALREADY_REGISTERED`, `LAST_ADMIN` (409), `PAYLOAD_TOO_LARGE` (413), `REQUEST_REJECTED` (other 4xx from the framework), `INTERNAL_ERROR` (500).
- **Rationale**: feature 001 defined no error body (only Nest's default `{ statusCode, message, error }`), but the spec and every later feature need one; CLAUDE.md's own example (`409 SEAT_UNAVAILABLE`) already assumes a code. An RFC keeps it standard and the `code` field keeps it machine-readable.
- **Alternatives**: **Nest's default body**: no stable codes, and `message` is sometimes a string and sometimes an array. **A custom envelope** (`{ error: { … } }`): no advantage over the RFC.

## R6. Request validation and email normalization (FR-001–FR-003, AC-02.2–AC-02.4, SEC-INPUT-001)

- **Decision**: Zod 4 schemas (listed) per request body, applied by a small `ZodValidationPipe` in `common/validation/` that turns issues into `VALIDATION_FAILED` with one `errors` entry per field. Each schema is `.strict()` (unknown fields such as `role` are rejected, AC-02.4) and is typed with `satisfies z.ZodType<components['schemas']['…']>`. That check is **one-way**: it fails the build when the schema can produce a value the contract type does not allow, but not when the schema rejects a request the contract allows (for example a field the contract makes optional that the schema still requires). Each request schema therefore also has **contract boundary unit tests** (`auth.schemas.spec.ts`, `users.schemas.spec.ts`): every boundary the contract allows is accepted (minimum and maximum lengths, every enum value, an email with surrounding whitespace, optional fields left out) and the values just outside are rejected.
  - **Email**: the raw request value may be up to 320 characters, so surrounding whitespace never pushes a valid address over the limit. It is trimmed and lower-cased (the whole address), then checked as an email of at most 254 characters. The contract states the same two limits (`Email` has `maxLength: 320` and no `format`, because a padded address is not a valid `format: email` value; its description states the normalized rule). The normalized value is what is stored and compared, at registration, login and initial-admin seeding (FR-002).
  - **Password**: 8 to 128 **characters**, counted as Unicode code points (`[...password].length`), not UTF-16 units. Over-long values are rejected before hashing (spec Edge Cases).
    - `PasswordHasher` normalizes to **NFC** before hashing and verifying, so registration, login and the initial admin share one rule. NFC is the form RFC 8265 prescribes for passwords (`OpaqueString`); NFKC would also merge characters that look different. Changing the form later would lock out every account whose password it affects.
    - Lengths are counted on the value as sent, so the contract's limits stay exact.
  - **Login** checks only presence and maximum lengths: a malformed email simply fails as `INVALID_CREDENTIALS`, which reveals nothing.
- **Alternatives**: `class-validator` DTOs with `ValidationPipe` (a second validation library next to Zod, which the config already uses); `nestjs-zod` (an extra dependency for a 20-line pipe).

## R7. Authorization guards (FR-010–FR-012, AC-02.9–AC-02.13)

- **Decision**: two global guards registered with `APP_GUARD`, in this order:
  1. `AccessTokenGuard`: skips handlers marked `@Public()`; otherwise requires a valid bearer token (R2) and attaches `{ userId, role, sessionId }` to the request. Missing or invalid → 401 `UNAUTHORIZED`.
  2. `RolesGuard`: when a handler has `@Roles(...)`, the token's role must be one of them, otherwise 403 `FORBIDDEN`. A request without an identity is refused too, so combining `@Roles()` with `@Public()` by mistake closes the endpoint.
  - `@CurrentUser()` reads the attached identity. Roles never come from the request body (FR-012).
  - Public handlers in this feature: `register`, `login`, `refresh`, `logout`, and both health checks (which gain `@Public()`).
- **AC-02.13 check**: an integration test uses Nest's `DiscoveryService` to list every route in the application and calls each one without a token. The routes that answer anything but 401 must be exactly the approved list. This checks what a caller gets, not which decorator is present, so an endpoint that opens up for any reason fails the test until it is added to the list on purpose. A second test compares the routes marked `@Public()` with the same list, because a public endpoint that answers 401 itself would otherwise look protected.
- **Alternatives**: per-controller `@UseGuards` (easy to forget: insecure by default).

## R8. Role changes and the last admin (FR-013–FR-015, AC-02.14–AC-02.17)

- **Decision**: `PUT /users/{userId}/role` with `{ role }`, admin only. It runs in one transaction that first takes an **advisory lock** shared by all role changes (`` $executeRaw`SELECT pg_advisory_xact_lock(…)` ``, SEC-DB-001), so they run one after the other. It then reads the caller's account and answers 403 `FORBIDDEN` unless that is still an admin (AC-02.28); the token alone is not enough. Next it reads the target and, when an admin would lose the role, looks for another admin; without one the request fails with 409 `LAST_ADMIN`. Otherwise the role is updated and, after the commit, an `auth.role.changed` event is logged. Setting the role a user already has returns 200 with the unchanged account, writes nothing and logs nothing.
- **Rationale**: two admins demoting each other, or both stepping down, at the same moment cannot leave zero admins, because the second change starts reading only after the first has committed: it finds a caller who is no longer an admin (403), or no other admin (409). Role changes are rare, so running them one at a time costs nothing. `PUT` fits a "set to this value" operation and is idempotent.
- **Convention**: any future write that can take an admin away (such as deleting accounts) must take the same lock.
- **Alternatives**:
  - **Locking the admin rows** (`SELECT … WHERE role = 'admin' FOR UPDATE`), the first version of this decision. A query that waits for a row lock keeps its old view of the table: it re-checks the rows it already found but misses an account that became admin meanwhile. Checked on PostgreSQL 18: an admin who steps down while another is being promoted was wrongly refused as the last one.
  - **A count without a lock** (race), or **serializable isolation** (retry logic for one rare operation).

## R9. Initial admin (FR-016, AC-02.18, AC-02.19)

- **Decision**: optional `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_PASSWORD` (both or neither, with the same rules as registration; R10). An `InitialAdminSeeder` in **`AuthModule`** runs on `OnApplicationBootstrap`. It lives with authentication, not with users, because it creates credentials: it reuses `RegistrationService`'s normalization and `PasswordHasher`, and keeping it out of `UsersModule` avoids a `users` → `auth` dependency. It hashes the password and inserts the admin with `createMany({ data, skipDuplicates: true })`, which is `INSERT … ON CONFLICT DO NOTHING`. An existing account with that email is never changed, whatever its role or password, and two instances starting together cannot create duplicates.
- **Alternatives**: a Prisma seed script (must be run by hand on each deployment); an `upsert` (would need care never to update).

## R10. Configuration

- **Decision**: the Zod env schema from feature 001 gains:

  | Variable                 | Rule                                                               |
  | ------------------------ | ------------------------------------------------------------------ |
  | `JWT_ACCESS_SECRET`      | Required, at least 32 characters. Never logged (error names only). |
  | `INITIAL_ADMIN_EMAIL`    | Optional; a valid email. Required when the password is set.        |
  | `INITIAL_ADMIN_PASSWORD` | Optional; 8–128 characters. Required when the email is set.        |

  `apps/api/.env.example` gets placeholders; the CI `test` and `contract` jobs set CI-only values in the job environment.

## R11. Database schema and migrations

- **Decision**: the first Prisma models (`User`, `Session`, `RefreshToken`, enums `Role` and `SessionRevokedReason`) and the project's first migration (`prisma migrate dev --name auth`). Feature 001's integration tests have no Jest global setup: each test file starts its own Postgres container (`health.int-spec.ts`). A shared helper, `test/support/database.ts`, therefore starts the container and runs `prisma migrate deploy` against it, and every auth and users test file calls it in `beforeAll`. Files stay isolated from each other and can run in parallel. The CI `contract` job runs `prisma migrate deploy` before starting the API, and the README's start steps gain it. Email uniqueness uses a plain unique index on the normalized email (R6).
- **Alternatives**: `citext` for case-insensitive email (needs a Postgres extension; the app already normalizes); `prisma db push` in tests (would not test the real migration).

## R12. Security log events (FR-024, AC-02.27, SC-004)

- **Decision**: a `SecurityEventLogger` in `common/security-events/` (exported by a small `SecurityEventsModule`) writes one `info` line per event through `nestjs-pino`'s `PinoLogger`, which already binds the request's `correlationId` (feature 001). Events and fields:

  | `event`                       | Fields besides `event`, `outcome`, `correlationId`                              |
  | ----------------------------- | ------------------------------------------------------------------------------- |
  | `auth.login.succeeded`        | `userId`, `sessionId`                                                           |
  | `auth.login.failed`           | `reason` (`unknown_email` or `wrong_password`), `userId` when known             |
  | `auth.refresh.reuse_detected` | `userId`, `sessionId`                                                           |
  | `auth.role.changed`           | `actorId`, `userId`, `oldRole`, `newRole`                                       |
  | `auth.logout`                 | `userId`, `sessionId` when a session was ended; `outcome: no_session` otherwise |

  Events are written **at every `LOG_LEVEL`** (FR-024). The request's logger is filtered by `LOG_LEVEL`, so at `warn` plain `info` lines would disappear. The event logger therefore writes through a child of it with its own `info` level, which keeps the correlation ID. The request's completion line still follows `LOG_LEVEL` (feature 001, AC-01.8).

  No event carries an email, password or token. Pino's `redact` list gains `password`, `refreshToken` and `accessToken`, each at the top level of a line and one level down (`*.password`; Pino's `*` matches exactly one level), as a safety net, although request bodies are not logged. `passwordHash` is listed the same way.

  Logged errors keep only `type`, `message`, `stack` and `code` (`logging/error-serializer.ts`). Pino's default serializer copies every property, and two Prisma errors carry the row being written: a failed constraint puts PostgreSQL's `Failing row contains (…)` in `meta`, and a `PrismaClientValidationError` prints the query's arguments in its message, also with `errorFormat: 'minimal'`. For the second kind only the stack frames are kept. Always log an error together with a message of your own: without one, Pino copies the error's message into `msg`, which no serializer sees.

- **Location**: both feature modules write events (`auth.role.changed` comes from `UsersModule`, the rest from `AuthModule`). A logger inside `auth/` would make `UsersModule` depend on `AuthModule`, which already depends on `UsersModule`: a cycle. In `common/` it is a leaf both can import.
- **Tests**: integration tests capture log lines through the existing `LOG_DESTINATION` provider (feature 001) and assert one event per action (AC-02.27). A final suite-level check scans all captured output for every test password and issued token (SC-004).

## R13. Login timing and the SC-009 measurement

- **Decision**: for an unknown email, login still verifies the password against a dummy argon2id hash computed at start-up, so both failure cases take about the same time (AC-02.7 in spirit; the spec's tests compare responses). SC-009 is measured by `test/perf/login.perf-spec.ts`, which fires 50 concurrent logins for 50 seeded accounts at one API instance with Supertest, computes p50, p95 and max, and asserts p95 under 1 s. Like k6 later, it is a benchmark, not a fifth test type (TS-TEST-002 notes). It runs in its own Jest project through `pnpm test:perf`, alone, and is **not** part of `pnpm test` or the CI gate. The machine, p50, p95 and max are recorded in `specs/002-user-auth/verification.md` before merge, and the measurement is repeated whenever the hashing parameters change.
- **Why not in CI**: GitHub's standard runners have 2 vCPUs, and Jest runs test files in parallel workers. argon2id is CPU-bound, so a p95 measured there depends on which other suites happen to run at the same time. That makes a flaky gate, not a measurement. SC-009 is a success criterion, not an AC, so Principle III does not require a gating test.
- **Alternatives**: k6 (Phase 2, Principle V); running the perf test in CI with `--runInBand` (still shares the runner with Postgres and the API, and doubles as a slow gate).

## R14. Rate limiting on login (SEC-API-001) — deferred

- **Decision**: no rate limiting in this feature. SEC-API-001 requires it on public endpoints **through Redis**, and Redis arrives in Phase 2, where the roadmap introduces rate limiting. The spec already defers it (Assumptions). Recorded as a justified deviation in the plan's Complexity Tracking. Until then, argon2id's cost and identical failure responses limit what brute force can learn or achieve, and Phase 0 has no public deployment.
- **Alternatives**: in-memory throttling (`@nestjs/throttler`): a technology not in the tech stack that would be replaced in Phase 2 and does not work across instances.

## R15. Contract check with authentication (Principle II, ADR 0001)

- **Decision**: the CI `contract` job sets `JWT_ACCESS_SECRET` and the initial-admin variables, runs migrations, starts the API, and `scripts/contract-check.mjs` logs in as the initial admin and passes `Authorization: Bearer <token>` to Schemathesis. Protected operations are then exercised both with a valid token (Schemathesis's generated cases) and without one (401, documented). The admin's token can change roles only for UUIDs Schemathesis invents, which answer 404 on the disposable database. No new check is enabled; the four checks of ADR 0001 stay.
- **Schemathesis's automatic sign-up is off** (found in T002): from a register and a login operation, Schemathesis 4.35 infers a sign-up flow and creates an account of its own before testing. In 4.35.3 that step looks for `properties` directly in the register operation's request body schema. Ours is a `$ref` to `RegisterRequest`, so it finds none and crashes with `RuntimeError: generator raised StopIteration`. Verified both ways: inlining the schema stops the crash, and so does `auto-signup = false`. The contract is valid OpenAPI, so it stays unchanged, and `scripts/schemathesis.toml` turns the step off; the check does its own login anyway.
- **No `default` responses** (changed after T012). The first version of the contract gave every feature 002 operation a `default` Problem response. Schemathesis accepts any undocumented status that matches it, so once every error was problem details, the 404 of an endpoint that does not exist passed the check. Each operation now lists its error statuses, and an unlisted one fails. Two limits remain: `PUT /users/{userId}/role` documents 404 itself, so only its AC tests prove it exists; and a documented 500 passes, because `not_a_server_error` is off (ADR 0001).
