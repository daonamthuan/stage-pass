# Implementation Plan: US-09 See your own account, and refuse calls without a token

**Branch**: `feature/009` | **Date**: 2026-12-25 | **Spec**: [spec.md](spec.md)

## Summary

One guard in front of every operation checks the access token and attaches the caller to the request. Operations are closed unless they carry `@Public()`. `GET /users/me` is the first one that needs a caller: it reads the account from the database and returns it. How tokens are checked follows [ADR 0004](../../docs/adr/0004-authentication-tokens-and-password-hashing.md), which does not change.

The code comes from `feature/002-impl` and is adapted where "Changes to the old code" says so.

## Technical Context

**Language/Version**: TypeScript 6.0 on Node.js 26

**Primary Dependencies**: NestJS 12.6, `@nestjs/jwt` 12, Prisma 7.10, Zod 4. Nothing new.

**Storage**: PostgreSQL 18, only read. No migration.

**Testing**: Jest 30, Supertest 7, Testcontainers 12

**Constraints**: the check of a token never touches the database (ADR 0004).

**Scale/Scope**: about 26 files and 500 added lines, about 60 of them for the contract, 170 for code and 270 for tests. That is inside the size guide of 30 files and 800 lines, also if it ends as far above its plan as the stories before it.

## Constitution Check

| Principle                           | Result | Why                                                                                                                           |
| ----------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------- |
| I. Spec first                       | ✅     | No code before gate 1. The prototype behind "What was checked" was thrown away.                                               |
| II. Contract-first                  | ✅     | The operation and the security scheme go into the shared contract first. The answer is tied to the generated type.            |
| III. Every AC is tested             | ✅     | See "Tests".                                                                                                                  |
| IV. Correctness before performance  | ✅     | No seat or payment. The one shortcut, no database read for each token, is an accepted decision (ADR 0004).                    |
| V. Evolve in stages                 | ✅     | Nothing new. The guard can move to the API gateway in Phase 5; the decorators stay with the operations.                       |
| VI, VII. State machines, messaging  | –      | None in this story.                                                                                                           |
| VIII. Observability is part of done | ⚠️     | Every refusal has its request line with status 401 and the correlation ID. No traces or metrics yet: see Complexity Tracking. |
| IX. Simplicity                      | ✅     | One guard and two decorators. Roles wait for TASK-010.                                                                        |
| Security                            | ✅     | Closed by default. The algorithm, the issuer and the audience are fixed, so the token cannot choose how it is checked.        |

### Complexity Tracking

| Deviation                                                                          | Why                                                                                                  | Simpler alternative rejected because                                       |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Principle VIII: no traces or metrics, only structured logs with the correlation ID | The roadmap brings OpenTelemetry, Prometheus and Grafana in Phase 7, as in features 006, 007 and 008 | Adding them now would bring in technology ahead of its phase (Principle V) |

## Design

### From a request to the caller

1. The logger and the body parser run first, as before. So a refused call has a correlation ID, and a body that cannot be read is refused before the token is looked at.
2. `AccessTokenGuard` runs before every operation, because it is registered as `APP_GUARD`. If the operation carries `@Public()`, it lets the call through and does not look at the token.
3. Otherwise it takes the token from the header `Authorization: Bearer <token>` and hands it to `AccessTokenService.verify`.
4. `verify` checks the signature with HS256 only, the issuer, the audience and the expiry, and then the claims with a Zod schema: account and session are UUIDs, the role is a known one, and there is an expiry. It returns the caller, or `undefined` for every token it refuses.
5. The guard attaches the caller to the request, or throws `UnauthorizedException`.
6. `@CurrentUser()` hands the caller to the operation. On a public operation it throws, so the mistake shows as a 500 in the first test and never as a missing user.

`GET /users/me` then takes only the account's ID from the caller. `UsersService` reads the account, and throws the same `UnauthorizedException` if there is none (AC-09.4). It never reads the role of the token, the address or the body, so AC-09.1 and AC-09.2 need no code of their own.

### Where the parts live

```text
common/access/     @Public(), @CurrentUser() and the type of the caller
auth/              the guard and the check of the token
```

`health`, `users` and later `events` and `booking` use the decorators, and none of them should depend on `auth`. `auth` already depends on `users`, so decorators in `auth` would make the two folders depend on each other. It also fits Phase 5, where the gateway checks tokens and the services keep their decorators.

### `@Public()` goes on one operation, never on a whole controller

The decorator only accepts methods; on a class it does not compile. So every open operation shows it at its own route, and nobody opens a new operation by adding it to an open controller.

### The answer to a refusal

`ProblemException` gets optional response headers, and the filter sends them. `UnauthorizedException` uses this for `WWW-Authenticate: Bearer`, which RFC 9110 asks of every such 401. RFC 6750 would let the header say `error="invalid_token"`; it does not, because every refusal looks the same (FR-005). The rate limit of Phase 2 will need the same way to send `Retry-After`.

`GET /users/me` sends no `Cache-Control`. Shared caches may not store the answer to a request with an `Authorization` header (RFC 9111), and the answer holds no token.

## Contract

[contracts/openapi.yaml](contracts/openapi.yaml) adds `GET /users/me`, the security scheme `bearerAuth`, the shared answer `Unauthorized` and the header `BearerChallenge`.

The contract is closed by default too: `security` at the top asks for a token everywhere, and the public operations keep the `security: []` they already have.

## What was checked

With a throwaway prototype of this design on `main`, against Postgres 18:

| Question                                                    | Result                                                                                                                                                      |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Are all calls of AC-09.3 refused alike?                     | Yes: 401, `UNAUTHORIZED` and the header, for 12 kinds of missing or wrong tokens. Also for `HEAD`, a slash at the end and `/USERS/ME`                       |
| What do an unknown address and broken JSON get?             | 404 `NOT_FOUND` and 400 `VALIDATION_FAILED`, without a token                                                                                                |
| What happens without a database?                            | 401 without a token, 500 `INTERNAL_ERROR` with a valid one                                                                                                  |
| Does the log hold a token?                                  | No. The header was already hidden (feature 001)                                                                                                             |
| Does the contract check pass, and what does it reach?       | It passes. Schemathesis 4.35.3 sees the security scheme, registers an account and logs in by itself, so it reaches the 200 and the 401 of the new operation |
| Can a test list every operation that the API really serves? | Yes, from the router of Express. It also lists the logger, under the path `/{*splat}`                                                                       |

**For TASK-013 and TASK-034**: the contract check already logs in as a customer. They only have to add a login as an admin and as an organizer.

## Tests

| AC      | Test                                                                                 | What it does                                                                                                                                                                                                                                                                     |
| ------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-09.1 | `test/users/current-user.int-spec.ts`                                                | Two users each get exactly their own ID, email and role. After a change of the role in the database, the old token gets the new role                                                                                                                                             |
| AC-09.2 | `test/users/current-user.int-spec.ts`                                                | Ana's token with Binh's ID and the role `admin` in the address, in headers and in the body: Ana's stored account                                                                                                                                                                 |
| AC-09.3 | `test/auth/access-token.int-spec.ts`, `src/auth/tokens/access-token.service.spec.ts` | Every kind of call in the AC, against an operation of the test that counts its runs: the same 401 without the correlation ID, the header, and a count of 0 (SC-003). Unit: valid until the last millisecond and refused at the expiry; each wrong claim, algorithm and signature |
| AC-09.4 | `test/users/current-user.int-spec.ts`                                                | Delete the account, then use its token: the same 401                                                                                                                                                                                                                             |
| AC-09.5 | `test/auth/access-token.int-spec.ts`                                                 | Each of the four operations without a token and with a wrong one: 200 or 201                                                                                                                                                                                                     |
| AC-09.6 | `test/auth/public-operations.int-spec.ts`, `test/auth/access-token.int-spec.ts`      | Calls every operation that the router serves, without a token: those that do not answer `UNAUTHORIZED` are exactly the approved list (SC-002). An operation of the test without a decorator is closed                                                                            |
| AC-09.7 | `test/auth/access-token.int-spec.ts`                                                 | The last test of the file searches its whole log and every answer but those of the login for every token that was used                                                                                                                                                           |

- Every error goes through `expectProblem` of feature 006.
- Before the refusals, a control shows that the test's own signature is accepted, with `Bearer` and with `bearer`. Otherwise a mistake in the test would look like a refusal.
- `public-operations.int-spec.ts` needs no database, so it also checks the edge case without one: 401 without a token, 500 with a valid one.
- The controllers in `errors.int-spec.ts` and `errors-database.int-spec.ts` get `@Public()`, because those tests are not about tokens. The operation of AC-06.5 that fails halfway now waits until its first part is sent: behind a guard, a failure in the same moment cuts the connection before anything leaves. These are the only changes to tests of other stories.

## Project Structure

```text
packages/contracts/openapi.yaml                # + GET /users/me, bearerAuth
apps/api/src/
├── common/
│   ├── access/
│   │   ├── authenticated-user.ts              # the caller, and a request that may have one
│   │   ├── public.decorator.ts
│   │   └── current-user.decorator.ts
│   └── errors/
│       ├── problem.exception.ts               # + headers, UnauthorizedException
│       └── problem-details.filter.ts          # + sends the headers
├── auth/
│   ├── access-token.guard.ts
│   ├── auth.module.ts                         # + APP_GUARD
│   ├── auth.controller.ts                     # + @Public()
│   └── tokens/access-token.service.ts         # + verify, .spec.ts
├── users/
│   ├── users.controller.ts                    # GET /users/me
│   ├── users.service.ts
│   ├── users.module.ts
│   └── users.repository.ts                    # + findById
└── health/health.controller.ts                # + @Public()
apps/api/test/
├── support/accounts.ts                        # register and log in
├── auth/access-token.int-spec.ts
├── auth/public-operations.int-spec.ts
├── users/current-user.int-spec.ts
├── errors.int-spec.ts                         # + @Public()
└── errors-database.int-spec.ts                # + @Public()
README.md
```

## Changes to the old code

1. **The decorators are in `common/access`**, not in `auth/access`. See "Where the parts live".
2. **`@Public()` only on operations.** The old one also worked on a controller.
3. **No clock to inject**, as TASK-008 decided. The unit test uses the fake timers of Jest.
4. **One check of the public operations instead of two.** The old tests compared the list with what a caller gets and with the decorators, because a public operation could answer 401 itself. The code tells them apart: only the guard and a missing account answer `UNAUTHORIZED`. The list comes from the router, not from the metadata of NestJS, so it holds what is really served.
5. **No unit test of the guard.** The integration test covers the same cases with the real API.
6. **The 401 has no `detail`**, like every error since TASK-006.
7. **Left for their own stories**: the guard for roles (TASK-010), and the public operations for refreshing and logging out (TASK-012).

## Risks

- **"Browse upcoming events" (TASK-023) may be merged first.** It brings public operations. Whoever merges second marks them with `@Public()` and adds them to the list; the check of AC-09.6 fails until then. If that happens here, it needs no new approval, because their own spec declares them public.
- **An operation that forgets `@Public()`** answers 401 to everyone. That is the safe direction, and the first test of that story shows it.
- **Every later story in Phase 0, and every one in Phase 1 with a caller, waits for this one** or for TASK-010 behind it.
