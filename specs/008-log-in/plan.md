# Implementation Plan: US-08 Log in

**Branch**: `feature/008` | **Date**: 2026-12-24 | **Spec**: [spec.md](spec.md)

## Summary

`POST /auth/login` looks up the account, checks the password against its argon2id hash, stores a session with the digest of a new refresh token, signs an access token and writes one security event. Tokens and sessions follow [ADR 0004](../../docs/adr/0004-authentication-tokens-and-password-hashing.md). The story brings what tokens need: two tables, the secret `JWT_ACCESS_SECRET`, and a logger for security events that no log level can silence.

The code comes from `feature/002-impl` and is adapted where "Changes to the old code" says so.

Storing the session and its token is the first transaction of the API. See "The transaction".

## Technical Context

**Language/Version**: TypeScript 6.0 on Node.js 26

**Primary Dependencies**: NestJS 12.6, Prisma 7.10, Zod 4, Pino 10, argon2 0.45. New: `@nestjs/jwt` 12, the library that ADR 0004 names (MIT licence).

**Storage**: PostgreSQL 18. New tables `sessions` and `refresh_tokens`.

**Testing**: Jest 30, Supertest 7, Testcontainers 12

**Constraints**: no rate limit before Phase 2 (Complexity Tracking).

**Scale/Scope**: about 27 files and 760 added lines, counted from the old files: about 95 for the contract, 330 for code and 335 for tests. That is just inside the size guide of 30 files and 800 lines. TASK-006 and TASK-007 both ended above their plan, so this one probably passes 800 too. No part is worth a task of its own: the tables, the secret and the events mean nothing without the login. If the story passes about 900 lines while it is built, I stop and ask.

## Constitution Check

| Principle                           | Result | Why                                                                                                                                    |
| ----------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| I. Spec first                       | ✅     | No code before gate 1.                                                                                                                 |
| II. Contract-first                  | ✅     | The operation goes into the shared contract first. The request schema and the answer are tied to the generated types.                  |
| III. Every AC is tested             | ✅     | See "Tests".                                                                                                                           |
| IV. Correctness before performance  | ✅     | Session and token are stored together or not at all. A transaction that stalls cannot lose later writes (TASK-021).                    |
| V. Evolve in stages                 | ✅     | Postgres only. `@nestjs/jwt` implements the JWT that the constitution asks for.                                                        |
| VI, VII. State machines, messaging  | –      | None in this story.                                                                                                                    |
| VIII. Observability is part of done | ⚠️     | Every attempt has a security event and a request line with the same correlation ID. No traces or metrics yet: see Complexity Tracking. |
| IX. Simplicity                      | ✅     | Only what a login needs. Checking an access token, refreshing and ending a session wait for their stories, and so do their columns.    |
| Security                            | ⚠️     | The secret comes from the configuration and is checked at start-up. A public endpoint without a rate limit: see Complexity Tracking.   |

### Complexity Tracking

| Deviation                                                                          | Why                                                                                                                                                                                                                  | Simpler alternative rejected because                                                                  |
| ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| SEC-API-001: a public endpoint without a rate limit                                | The rule asks for limits through Redis, which arrives in Phase 2. Until Phase 8 nothing is deployed publicly. Passwords can be guessed as fast as the hash allows, and every refused attempt is in the log (AC-08.6) | A limit in memory would need a technology that is not in the tech stack, and Phase 2 would replace it |
| Principle VIII: no traces or metrics, only structured logs with the correlation ID | The roadmap brings OpenTelemetry, Prometheus and Grafana in Phase 7, as in features 006 and 007                                                                                                                      | Adding them now would bring in technology ahead of its phase (Principle V)                            |

## Design

### From a request to the tokens

1. `ZodValidationPipe` with `LoginRequestSchema` (`auth/auth.schemas.ts`), a strict object. Email: the rules of a registration, which both schemas share. That a text is no email address tells nothing about accounts, so it gets a 400 (AC-08.3). It also never reaches Postgres, which fails on a NUL character. Password: 1 to 128 characters. A password that is too short for an account gets the 401 of a wrong one.
2. `LoginService` finds the user.
3. `PasswordHasher.verify(hash, password)` checks the password. Without a user, `hash` is undefined, and it checks against a hash of random bytes that it makes at start-up with the same parameters. There is one path for both cases, so nobody can forget the second one.
4. `SessionsRepository.start` creates the session and its first refresh token in one transaction.
5. `AccessTokenService.sign` signs the token.
6. `SecurityEventLogger` writes the event, and the answer goes out with `Cache-Control: no-store`.

A refusal ends after step 3 with the event and `InvalidCredentialsException`, a new subclass of `ProblemException`.

The 401 has no `WWW-Authenticate` header, although RFC 9110 asks for one. The header names a scheme to try again with, and a login has none. The 401 of protected operations gets `Bearer` in TASK-009.

### Tokens

| Token         | Form                                                                                                                         | Lives                          |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| Access token  | JWT, HS256. Claims `sub` (account), `role`, `sid` (session), `iat`, `exp`, and `iss` and `aud`, both `stagepass-api`         | 15 minutes, not stored         |
| Refresh token | 32 random bytes in base64url, 43 characters. The table holds its SHA-256 digest; a slow hash adds nothing to 256 random bits | As long as the session: 7 days |

Both lifetimes are constants in the code, not configuration, because the spec fixes them.

### Tables `sessions` and `refresh_tokens`

```prisma
model Session {
  id            String         @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  userId        String         @map("user_id") @db.Uuid
  createdAt     DateTime       @default(now()) @map("created_at") @db.Timestamptz
  expiresAt     DateTime       @map("expires_at") @db.Timestamptz
  user          User           @relation(fields: [userId], references: [id], onDelete: Cascade)
  refreshTokens RefreshToken[]

  @@index([userId])
  @@map("sessions")
}

model RefreshToken {
  id          String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  sessionId   String   @map("session_id") @db.Uuid
  tokenDigest String   @unique @map("token_digest") @db.Char(64)
  createdAt   DateTime @default(now()) @map("created_at") @db.Timestamptz
  session     Session  @relation(fields: [sessionId], references: [id], onDelete: Cascade)

  @@index([sessionId])
  @@map("refresh_tokens")
}
```

- **Two tables**, because TASK-012 gives a session a new refresh token on every use and must still recognize the old ones.
- **The columns for ending a session and for a used token are not here.** Nothing in this story writes them. TASK-012 adds them; they can be empty, so old rows stay valid.
- **Both indexes serve the foreign keys.** Without them, deleting a user reads the whole table.

### The transaction

Storing a session and its token is the first transaction of the API. It holds only these two inserts: the password is checked before it and the access token is signed after it, so it never waits for anything but the database.

If the database stalls in the middle, Postgres ends the transaction after 4 seconds, and the login gets a 500. TASK-021 brought this limit ([research R4](../001-monorepo-foundation/research.md)). Without it, a login that stalled made the API lose later registrations that it had answered with 201.

Rejected: **one SQL statement that writes both rows**. It needs no transaction, but it is raw SQL for what Prisma does in one call, and TASK-012 cannot avoid transactions anyway.

### Security events

`SecurityEventLogger` (`common/security-events/`) writes through the logger of the request, so each event has its correlation ID. It uses a child logger with its own level, so `LOG_LEVEL=fatal` cannot silence it.

| Event                  | `outcome` | Other fields                                               |
| ---------------------- | --------- | ---------------------------------------------------------- |
| `auth.login.succeeded` | `success` | `userId`, `sessionId`                                      |
| `auth.login.failed`    | `failure` | `reason`, and `userId` when the reason is `wrong_password` |

The reason is only in the log, never in the answer. TASK-010 and TASK-012 add their events to the same class.

### Configuration

`JWT_ACCESS_SECRET` is required and has at least 32 characters. The placeholder in `apps/api/.env.example` is too short on purpose, so a copied file does not start the API with a secret that everyone knows. The comment next to it has the command that makes a real one.

**Everyone who pulls this change must add the variable to their `apps/api/.env`**; until then, the API names it and stops. The README and the quickstart of feature 001 get the step. CI and `tests/repo/contract.check.ts` start an API of their own and set a value that is used nowhere else.

### What the logger hides

`accessToken` and `refreshToken` join `password` in `logging/redacted-paths.ts`, at the top level of a line and one level down.

## Contract

[contracts/openapi.yaml](contracts/openapi.yaml) adds `POST /auth/login`, the schemas `LoginRequest` and `TokenPair`, and the header `NoStore`. The request has the same example as the registration, so the check logs in for real.

Schemathesis 4.35.3 passes with this contract, and its requests reach the 200, the 400 and the 401 of the login.

## What was checked

With throwaway scripts on the old code, on this machine:

| Question                                            | Result                                                                                     |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Does the time tell whether an email has an account? | No. The median of 60 requests is 28 ms for a wrong password and 28 ms for an unknown email |
| How long do 50 logins at once take?                 | The slowest 0.6 seconds. TASK-013 measures this properly                                   |
| What does a stalled database do to a login?         | See "The transaction"                                                                      |

## Tests

| AC      | Test                                                                             | What it does                                                                                                                                                                                                                                                                                                                    |
| ------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-08.1 | `test/auth/login.int-spec.ts`, `src/auth/tokens/access-token.service.spec.ts`    | The email with other case and spaces: 200 with exactly the five fields and both times; the signature is valid; the claims name the account, the role and the stored session. A second login adds a session and leaves the first. Unit: exactly the claims of the table above, and 15 minutes to the second                      |
| AC-08.2 | `test/auth/login.int-spec.ts`                                                    | Wrong password, a password of 3 characters and unknown email: the same 401 without the correlation ID, no session, and `PasswordHasher.verify` runs once for each (SC-002)                                                                                                                                                      |
| AC-08.3 | `test/auth/login.int-spec.ts`, `src/auth/auth.schemas.spec.ts`                   | Each kind of invalid field, with `ana@` and a NUL character for the email, all missing, and an unknown field: the fields are named, no value is repeated, no password is checked. Unit: the exact limits, and both schemas refuse the same emails                                                                               |
| AC-08.4 | `test/auth/login.int-spec.ts`                                                    | Register with each Unicode form and log in with the other                                                                                                                                                                                                                                                                       |
| AC-08.5 | `test/auth/login.int-spec.ts`, `src/logging/redacted-paths.spec.ts`              | The stored digest is the SHA-256 of the token; `Cache-Control: no-store`. With a constraint that refuses the token: 500 and no session. The last test of the file searches its whole log for every password, token and email address, and every answer but the successful ones for the tokens (SC-003). Unit: the hidden fields |
| AC-08.6 | `test/auth/login.int-spec.ts`, `test/auth/security-events-log-level.int-spec.ts` | Exactly one event with exactly the fields of the table for a success, a wrong password and an unknown email; none for a 400 or a 500. At `LOG_LEVEL=fatal` the event is still written, with its correlation ID. That test needs a file of its own, because only the first API of a process has its own log                      |
| AC-08.7 | `src/config/env.schema.spec.ts`                                                  | Missing, and 31 characters: refused, with the name and without the value. 32 characters are accepted. The placeholder of `.env.example` is refused                                                                                                                                                                              |

- Every error goes through `expectProblem` of feature 006.
- The database is real in every integration test.
- For the edge case of a database that stalls, `test/database/stalled-database.int-spec.ts` (TASK-021) tests the limit that every transaction has, with transactions of its own. No test stalls the transaction of a login.

## Project Structure

```text
packages/contracts/openapi.yaml                # + POST /auth/login
apps/api/package.json                          # + @nestjs/jwt
apps/api/.env.example                          # + JWT_ACCESS_SECRET
apps/api/prisma/
├── schema.prisma                              # + Session, RefreshToken
└── migrations/<timestamp>_sessions/
apps/api/src/
├── auth/
│   ├── auth.module.ts                         # + JwtModule and the new providers
│   ├── auth.controller.ts                     # + logIn
│   ├── auth.schemas.ts                        # + LoginRequestSchema, .spec.ts
│   ├── login.service.ts
│   ├── password-hasher.ts                     # + verify
│   ├── sessions/sessions.repository.ts        # start a session
│   ├── sessions/refresh-token.ts              # make one, and its digest
│   └── tokens/access-token.service.ts         # sign, + .spec.ts
├── users/users.repository.ts                  # + findByEmail
├── common/errors/problem.exception.ts         # + InvalidCredentialsException
├── common/security-events/                    # the logger and its module
├── config/env.schema.ts                       # + JWT_ACCESS_SECRET, .spec.ts
└── logging/redacted-paths.ts                  # + two fields, .spec.ts
apps/api/test/
├── support/app.ts                             # sets a secret for tests
├── auth/login.int-spec.ts
└── auth/security-events-log-level.int-spec.ts
.github/workflows/ci.yml                       # a secret for the contract job
tests/repo/contract.check.ts                   # the same
README.md, specs/001-monorepo-foundation/quickstart.md
```

## Changes to the old code

1. **`verify` takes an undefined hash** for an unknown email. The old code had a second method for it.
2. **No check of the stored hash's format** before argon2 reads it. Only our own code writes the column; if a hash is broken, a 500 with a log line is better than a wrong password that nobody can explain.
3. **No clock to inject.** The unit test uses the fake timers of Jest. If TASK-012 needs more to test the end of a session, it brings it.
4. **The column is `password`**, and schemas carry no error texts, as TASK-007 decided.
5. **The contract lists no 500 and has an example**, for the reasons in the [plan of feature 007](../007-register-account/plan.md#contract).
6. **Left for their own stories**: checking an access token (TASK-009), the other security events (TASK-010 and TASK-012), and the columns and code for refreshing and ending a session (TASK-012).

## Risks

- **The secret changes or leaks.** Whoever knows it can sign a token for any account. A new secret ends every access token at once, which is at most 15 minutes of work for the clients once they can refresh. There is no way to accept two secrets for a while; ADR 0004 leaves that to the service split.
- **An account changes between the check and the token.** The role in the token is the one read at the start of the login. A change in that moment counts from the next token on, as ADR 0004 accepts.
- **TASK-009 and TASK-011 wait for this story**, and everything after them in Phase 0 does too. A delay here delays the phase.
