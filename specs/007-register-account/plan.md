# Implementation Plan: US-07 Register an account

**Branch**: `feature/007` | **Date**: 2026-12-24 | **Spec**: [spec.md](spec.md)

## Summary

`POST /auth/register` checks the input with the pipe of feature 006, hashes the password with argon2id ([ADR 0004](../../docs/adr/0004-authentication-tokens-and-password-hashing.md)) and inserts a row into `users`, the first table of the database. The unique index on the email decides who is first; the API never looks before it inserts. The story also brings what a first table needs: a migration, a test helper with a migrated database, and the migration step in CI and in the set-up instructions.

The code comes from `feature/002-impl` and is adapted where "Changes to the old code" says so.

## Technical Context

**Language/Version**: TypeScript 6.0 on Node.js 26

**Primary Dependencies**: NestJS 12.6, Prisma 7.10, Zod 4, Pino 10. New: `argon2` 0.45, the supporting library that ADR 0004 names. Its install script stays denied in `pnpm-workspace.yaml`, because it ships ready-made binaries.

**Storage**: PostgreSQL 18. New table `users`, and the first migration.

**Testing**: Jest 30, Supertest 7, Testcontainers 12

**Constraints**: no rate limit before Phase 2 (Complexity Tracking).

**Scale/Scope**: about 27 files and 740 added lines, counted from the old files: about 115 for the contract, 270 for code and 350 for tests. That is inside the size guide of 30 files and 800 lines, but TASK-006 ended 45% over its plan, and the same would make this about 1,070. No part is worth a task of its own: the migration, the test helper and the CI step mean nothing without the endpoint. If the story passes the guide while it is built, I stop and ask.

## Constitution Check

| Principle                           | Result | Why                                                                                                                        |
| ----------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------- |
| I. Spec first                       | ✅     | No code before gate 1.                                                                                                     |
| II. Contract-first                  | ✅     | The operation goes into the shared contract first. The request schema and the answer are tied to the generated types.      |
| III. Every AC is tested             | ✅     | See "Tests". AC-07.6 sends 20 real requests against a real Postgres.                                                       |
| IV. Correctness before performance  | ✅     | One account for each email is guaranteed by a unique index, not by a check in the code.                                    |
| V. Evolve in stages                 | ✅     | Postgres only. `argon2` fills the choice that SEC-DATA-001 leaves to ADR 0004.                                             |
| VI, VII. State machines, messaging  | –      | None in this story.                                                                                                        |
| VIII. Observability is part of done | ⚠️     | Every registration has its request line with status and correlation ID. No traces or metrics yet: see Complexity Tracking. |
| IX. Simplicity                      | ✅     | Only what registration needs. Checking a password, changing a role and creating an admin wait for their stories.           |
| Security                            | ⚠️     | Passwords are hashed as SEC-DATA-001 says. A public endpoint without a rate limit: see Complexity Tracking.                |

### Complexity Tracking

| Deviation                                                                          | Why                                                                                                                                                                                                                         | Simpler alternative rejected because                                                                  |
| ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| SEC-API-001: a public endpoint without a rate limit                                | The rule asks for limits through Redis, which arrives in Phase 2. Until Phase 8 nothing is deployed publicly. One registration costs about 60 ms of CPU and 19 MB, and Node.js runs at most four of them at once by default | A limit in memory would need a technology that is not in the tech stack, and Phase 2 would replace it |
| Principle VIII: no traces or metrics, only structured logs with the correlation ID | The roadmap brings OpenTelemetry, Prometheus and Grafana in Phase 7, as in feature 006                                                                                                                                      | Adding them now would bring in technology ahead of its phase (Principle V)                            |

## Design

### From a request to an account

1. `ZodValidationPipe` with `RegisterRequestSchema` (`auth/auth.schemas.ts`), a strict object, so an unknown field is an error of its own (AC-07.4).
   - Email: at most 320 characters as sent, then trimmed and in lower case, then a valid address of at most 254 characters.
   - Password: 8 to 128 characters, counted as Unicode characters like the contract does, not as JavaScript string units. Zod's `min` and `max` count the same way (4.6.7), and the tests hold it with an emoji.
   - Every message says which rule was broken and never repeats the value. A schema declares only rules. `validationMessage` (`common/validation/validation-messages.ts`) gives each broken rule its text, with the limits of the rule in it. `ZodValidationPipe` and the configuration pass it to Zod when they parse, so nobody has to register it first. A rule that needs its own text can still bring one.
2. `RegistrationService` hashes the password and creates the user with the role `customer`.
3. `UsersRepository.create` inserts the row. Prisma's `P2002` (unique violation) becomes `EmailAlreadyRegisteredException`, a new subclass of `ProblemException`. The email is the only unique value a caller sends, so the code does not look at the name of the index.
4. The answer is built from `id`, `email` and `role` only, and never from the whole row.

`auth/` holds the endpoint and everything about passwords; `users/` holds the table and knows nothing of passwords but the hash. `auth/` depends on `users/`, never the other way round. TASK-008 to TASK-012 build on the same two modules.

### Table `users`

```prisma
model User {
  id        String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  email     String   @unique
  password  String
  role      Role     @default(customer)
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz
  updatedAt DateTime @default(now()) @updatedAt @map("updated_at") @db.Timestamptz

  @@map("users")
}
```

`Role` is a database enum with `customer`, `organizer` and `admin`. It has all three from the start, because the contract's `Role` and TASK-010 need them, and a new enum value would be another migration.

The column is called `password`, as the owner asked on 2026-12-24 at the code review: that it holds a hash goes without saying. The code uses the same name, so there is one name for one thing. Only `RegistrationService` turns a password into the hash that goes into the column, and the test of AC-07.5 fails if anything else is stored.

Rejected: the Postgres type `citext` for emails. It needs an extension, and the API normalizes the address anyway because it returns it.

### Password hash

`PasswordHasher` (`auth/password-hasher.ts`) normalizes the password to Unicode NFC and hashes it with argon2id and the parameters of SEC-DATA-001. ADR 0004 gets the Unicode form and the reasons for argon2id in this spec commit; until now they were only in the old research. In this story the class only hashes. Checking a password against a hash comes with login.

### What the logger hides

Request bodies are never logged. As a safety net, the logger hides `password`, at the top level of a line and one level down, next to the two headers it hides already. The list moves to `logging/redacted-paths.ts`. The stories that bring tokens add their names.

### Migrations

`prisma migrate deploy` creates the tables:

- **Tests**: `startDatabase()` in `test/support/database.ts` starts a Postgres container and applies the migrations, so the tests run on the real ones.
- **CI**: one step in the `contract` job, before the API starts.
- **Repository checks**: the same step in `tests/repo/contract.check.ts`, which starts an API of its own on an empty database. The owner allowed this change on 2026-12-24.
- **Developers**: a step in the README and in the quickstart of feature 001, with the hint to repeat it when a pull brings a new migration.

The API does not check at start-up whether the tables exist. Without them it starts, the health checks succeed and a registration gets a 500.

## Contract

[contracts/openapi.yaml](contracts/openapi.yaml) adds `POST /auth/register`, the schemas `RegisterRequest`, `UserAccount` and `Role`, and the shared error answers `BadRequest`, `PayloadTooLarge` and `UnsupportedMediaType`.

- **No operation lists the 500.** The contract check accepts every listed status, so a listed 500 would hide a server error. The description of the API says that any operation can answer it.
- **The request has an example**, so that the check creates a real account. Without one, almost every generated email is invalid and only 400 is tested.

Both were measured with Schemathesis 4.35.3, this contract and the old code:

| Database  | Result                                                                                                     |
| --------- | ---------------------------------------------------------------------------------------------------------- |
| Migrated  | Passes. The registration answered 201 three times, 409 21 times and 400 43 times                           |
| No tables | Fails with "Undocumented status code: 500". So the check also notices when the migration step is forgotten |

The check now creates accounts in the database of the API it runs against. The README says so.

## What was checked

The old documents assumed most of this. Checked with throwaway scripts on the old code, with argon2 0.45.3, Zod 4, Prisma 7.10.1 and Postgres 18:

| Question                                                                     | Result                                                                                                                             |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Does `argon2` work on Node.js 26 without its install script?                 | Yes, on Windows x64 and Linux x64. macOS is not checked                                                                            |
| How long does a hash take?                                                   | Median 58 to 64 ms; 20 at once took 0.3 to 0.5 s                                                                                   |
| Is normalizing needed?                                                       | Yes. Without it, the two forms of `mật khẩu 1` (10 and 14 characters as sent) do not match                                         |
| Does a NUL character cut the password off, as in some C libraries?           | No. In an email address, it is refused as invalid before Postgres sees it                                                          |
| Is a field named `__proto__` reported like any unknown field?                | Yes                                                                                                                                |
| Do 20 registrations at once with one email give one account?                 | Yes: one 201 and 19 times 409, the slowest after 0.5 s                                                                             |
| What happens when the table is locked for longer than the 5 s of the client? | A 500 after 5.2 s, the row is stored when the lock ends, and the next try gets 409. TASK-012 brings time limits on the server side |
| Do half characters (a lone surrogate, `\ud800` in JSON) count as different?  | No, all of them become the same replacement character before the hash. Accepted, because no keyboard produces one                  |

## Tests

| AC      | Test                                                                                                       | What it does                                                                                                                                                                                                                                                                                                                                                                                |
| ------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-07.1 | `test/auth/register.int-spec.ts`                                                                           | 201 with exactly `id`, `email` and `role: customer`; the row matches                                                                                                                                                                                                                                                                                                                        |
| AC-07.2 | `test/auth/register.int-spec.ts`                                                                           | The same address with other case and spaces: 409, one row, and its hash is unchanged                                                                                                                                                                                                                                                                                                        |
| AC-07.3 | `test/auth/register.int-spec.ts`, `src/auth/auth.schemas.spec.ts`                                          | Each kind of invalid field, both missing, and 10,000 characters: the fields are named, the answer repeats no value, the hasher is not called, no row. An invalid password with a taken email: still 400, without a word about the email. Unit: the exact limits of email and password, what counts as one character, spaces kept in a password, and the unusual addresses of the edge cases |
| AC-07.4 | `test/auth/register.int-spec.ts`                                                                           | `role: admin`: 400 that names `role`, no row                                                                                                                                                                                                                                                                                                                                                |
| AC-07.5 | `test/auth/register.int-spec.ts`, `src/auth/password-hasher.spec.ts`, `src/logging/redacted-paths.spec.ts` | Two accounts with one password: different argon2id hashes; again with a constraint that refuses the row. The last test of the file searches its whole log and all its answers for the passwords and hashes (SC-002). The logger of the API hides the fields and headers. Unit: the parameters of SEC-DATA-001; the hidden fields                                                            |
| AC-07.6 | `test/auth/register.int-spec.ts`                                                                           | 20 requests at once: one 201, 19 times 409, one row (SC-001)                                                                                                                                                                                                                                                                                                                                |
| AC-07.7 | `test/auth/register.int-spec.ts`                                                                           | Register with each form; the stored hash matches the other form                                                                                                                                                                                                                                                                                                                             |

- Every error goes through `expectProblem` of feature 006.
- The database is real in every integration test; one file starts one container.
- The two edge cases about a database that is down or too late have no test here. The first is AC-06.5, and TASK-012 tests the second together with the time limits that change it.

## Project Structure

```text
packages/contracts/openapi.yaml                # + POST /auth/register
pnpm-workspace.yaml                            # argon2 needs no install script
apps/api/package.json                          # + argon2
apps/api/prisma/
├── schema.prisma                              # + User, Role
└── migrations/<timestamp>_users/              # the first migration, and migration_lock.toml
apps/api/src/
├── app.module.ts                              # + AuthModule
├── auth/
│   ├── auth.module.ts
│   ├── auth.controller.ts
│   ├── auth.schemas.ts                        # + .spec.ts
│   ├── password-hasher.ts                     # + .spec.ts
│   ├── password-policy.ts                     # the limits, which TASK-008 and TASK-011 reuse
│   └── registration.service.ts
├── users/
│   ├── users.module.ts
│   ├── users.repository.ts
│   ├── user-account.ts                        # from a row to the answer
│   └── email.ts                               # normalize and check
├── common/errors/
│   ├── problem.exception.ts                   # + EmailAlreadyRegisteredException
│   └── to-problem-exception.ts                # its text moves
├── common/validation/
│   ├── validation-messages.ts                 # the text of every broken rule, + .spec.ts
│   └── zod-validation.pipe.ts                 # its texts move
├── config/env.schema.ts                       # its texts move
└── logging/
    ├── redacted-paths.ts                      # + .spec.ts
    └── logging.module.ts                      # uses the list
apps/api/test/
├── support/database.ts                        # + startDatabase()
└── auth/register.int-spec.ts
.github/workflows/ci.yml                       # migrate before the API starts
tests/repo/contract.check.ts                   # the same
README.md, specs/001-monorepo-foundation/quickstart.md
```

## Changes to the old code

1. **The contract lists no 500**, for the reason under "Contract". The old one did.
2. **The answer to a bad request also covers `REQUEST_REJECTED`**, which a compressed body that cannot be unpacked gets (AC-06.3).
3. **The request has an example** in the contract.
4. **The answer repeats nothing the visitor typed** is now part of AC-07.3 and tested.
5. **The pattern for email addresses** is our own. Zod's refuses an international last part (`.xn--p1ai`) and an apostrophe right before the `@`, and accepts a domain part that ends with a hyphen.
6. **The column is `password`**, not `password_hash`, and schemas carry no error texts. TASK-008 and TASK-011 take over both when they adapt the old code.
7. **Left for their own stories**: checking a password and the hash for unknown emails (TASK-008), the list of roles (TASK-010), creating an account only if it is absent (TASK-011), time limits on the server side of the database (TASK-012), and the names of tokens in the list of hidden fields.
8. **Left out**: the tests of the repository and of the email and password helpers alone. The tests above cover the same cases.

## Risks

- **`argon2` without a ready-made binary** for a contributor's system. Version 0.45.3 has none for Macs with an Intel processor; the owner decided on 2026-12-24 not to support them. For any other system, ADR 0004 names `@node-rs/argon2`, with the same hash format, as the way out.
- **A later migration forgotten on a laptop** shows up as a 500. The README names the step, and CI always starts from an empty database.
- **A plain password in the column.** The request and the row both call it `password`, so a writer that forgets to hash still compiles. Three tests cover registration. TASK-011 is the second writer and needs a test that the column holds a hash.
- **An email stored without `normalizeEmail`.** The unique index compares the exact text, so one account for each address also needs every writer to normalize first. Registration is the only one now. TASK-011 is the second and needs a test for it, or a `CHECK` in the database.
- **`P2002` from another unique column.** If `users` ever gets a second one that a caller can fill, `UsersRepository.create` must tell them apart.
