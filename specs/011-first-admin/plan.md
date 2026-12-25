# Implementation Plan: US-11 Create the first admin from configuration

**Branch**: `feature/011` | **Date**: 2026-12-25 | **Spec**: [spec.md](spec.md)

## Summary

`INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_PASSWORD` join the configuration, both or neither, with the rules of a registration. When the API starts, one new class hashes the password and inserts the admin, or does nothing if the email is taken. No endpoint, no table and no event changes, so there is no `contracts/` folder.

The code comes from `feature/002-impl` and is adapted where "Changes to the old code" says so.

## Technical Context

**Language/Version**: TypeScript 6.0 on Node.js 26

**Primary Dependencies**: NestJS 12.6, Prisma 7.10, Zod 4, Pino 10, argon2 0.45. Nothing new.

**Storage**: PostgreSQL 18, the table `users` as it is

**Testing**: Jest 30, Supertest 7, Testcontainers 12

**Constraints**: a start must not depend on the database (AC-01.23).

**Scale/Scope**: about 11 files and 400 added lines, counted from the old files: 100 for code, 280 for tests and 20 for the README.

**When the code starts**: after "See your own account" (TASK-009, daonamthuan/stage-pass#30) is merged. This story needs nothing from it, but both change `auth.module.ts` and `users.repository.ts`. "Browse upcoming events" (TASK-023, daonamthuan/stage-pass#31) may come before or after: the two only add texts to the same file.

## Constitution Check

| Principle                           | Result | Why                                                                                                           |
| ----------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------- |
| I. Spec first                       | ✅     | No code before gate 1.                                                                                        |
| II. Contract-first                  | –      | No endpoint and no event changes.                                                                             |
| III. Every AC is tested             | ✅     | See "Tests".                                                                                                  |
| IV. Correctness before performance  | ✅     | The unique index on the email decides between instances that start together, not a look-up before the insert. |
| V. Evolve in stages                 | ✅     | Nothing new in the stack.                                                                                     |
| VI, VII. State machines, messaging  | –      | None in this story.                                                                                           |
| VIII. Observability is part of done | ⚠️     | Every outcome that needs attention has a log line. No traces or metrics yet: see Complexity Tracking.         |
| IX. Simplicity                      | ✅     | One class with one statement for every case. No retries, no command to run by hand.                           |
| Security                            | ✅     | The password comes from the configuration, is checked at start-up, and is stored and logged like any other.   |

### Complexity Tracking

| Deviation                                            | Why                                                                                                  | Simpler alternative rejected because                                       |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Principle VIII: no traces or metrics, only log lines | The roadmap brings OpenTelemetry, Prometheus and Grafana in Phase 7, as in features 006, 007 and 008 | Adding them now would bring in technology ahead of its phase (Principle V) |

## Design

### What happens at a start

1. `parseEnv` checks the two variables with all the others. If something is wrong, the API stops here.
2. NestJS runs every `onModuleInit`; the database connection opens here.
3. `InitialAdminSeeder` (`auth/initial-admin.seeder.ts`) runs in `onApplicationBootstrap`. Without a configured admin it does nothing.
4. The port opens. So whoever reaches the API can already log in as the admin.

The seeder lives in `auth`, because it creates a login: it uses the `PasswordHasher` there and the `UsersRepository` that `users` exports, exactly as `RegistrationService` does.

### One statement for every case

The seeder hashes the password and calls `UsersRepository.createIfAbsent`, which is `createMany` with `skipDuplicates`: `INSERT … ON CONFLICT DO NOTHING`.

| Outcome                                             | What follows                                                                    |
| --------------------------------------------------- | ------------------------------------------------------------------------------- |
| One row was written                                 | `info`: the admin was created                                                   |
| No row was written, and the account is an admin     | Nothing. This is every later start                                              |
| No row was written, and the account is not an admin | `warn`: the account of the configured email is not an admin and was not changed |
| Anything failed                                     | `error` with the cause, and the start goes on. A restart tries again            |

- **No case can change an account**, because nothing in this path updates.
- **Every start pays for one hash**, also when the account exists. That is about 0.1 seconds once per start, and it keeps one path for all cases.
- **The error is logged through the serializer of feature 006** (`{ err }` with a text of its own, SEC-LOG-001), because an error of Prisma can quote what was to be written. No line has the email address.
- **A database that hangs** delays the start by the limits that exist already: 2 seconds to connect and 5 seconds for each of at most two queries.

### Configuration

| Variable                 | Rule                                                                            |
| ------------------------ | ------------------------------------------------------------------------------- |
| `INITIAL_ADMIN_EMAIL`    | Optional; the `email` rule of `RegisterRequestSchema`, which also normalizes it |
| `INITIAL_ADMIN_PASSWORD` | Optional; the `password` rule of `RegisterRequestSchema`                        |

- **The rules are the schema of the registration itself**, not a copy, so the two can never differ. `config/env.schema.ts` therefore imports `auth/auth.schemas.ts`, a file with nothing but rules, which imports nothing from `config`.
- **Both or neither**: two checks on the whole object. They run even if another variable is wrong, so one error names everything (FR-007 of feature 001). The text stands with the others in `validation-messages.ts`.
- **`AppConfig` gets one optional field `initialAdmin`** with email and password, so no other code sees half of it.
- **`apps/api/.env.example`** has both lines commented out, so a copied file has no admin. The password in it is too short on purpose, like the secret of TASK-008: whoever only removes the comment signs gets an error, not an admin with a password that everyone knows.
- **A `#` ends a value in a `.env` file**, without a warning. `INITIAL_ADMIN_PASSWORD=long-password#1` creates an admin whose password is `long-password`. The example file and the README say to put the password in single quotes.

### Rejected

- **Look for the account, then insert**: two instances both find nothing, and the slower one fails on the unique index. See "What was checked".
- **An upsert**: it would need care never to update, and doing nothing is the whole point.
- **A script that the operator runs once**: a step to forget in every new environment, and it needs access to the database.
- **A migration that inserts the admin**: the password or its hash would be in the repository.
- **Trying again in the background until the database answers**: a timer to manage and to stop, for a case that a restart solves.
- **Stopping the start when the admin cannot be created**: a dead database would then stop the API, against AC-01.23.
- **Making an existing account an admin**: anyone can register an address, so whoever takes the configured one first would become an admin.
- **A security event for the new admin**, so that no log level hides it: whoever can configure an admin can also set the log level, so it would protect nothing.

## What was checked

With a throwaway copy of `main` and a sketch of this design, on this machine, each time with the built API as a process of its own:

| Question                                            | Result                                                                                                                                                     |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 5 instances at once, insert or do nothing           | 3 of 3 rounds: one account, one "created", no error, no warning                                                                                            |
| 5 instances at once, look for the account first     | One account, but errors in 2 of 3 rounds: 3 and 4 of the 5 instances fail on the unique index                                                              |
| What does it add to a start?                        | About 0.1 seconds                                                                                                                                          |
| Database down, not migrated, or paused              | The API starts and logs one error. Liveness answers after 1.4 seconds with the database down and 3.3 seconds with it paused                                |
| Does a log line show the email, password or hash?   | No, in none of these cases                                                                                                                                 |
| Does a wrong configuration stop the API?            | Yes, with exit code 1 and one line that names every wrong variable: one of the two alone, both empty, a bad email with a short password. No value is shown |
| How does Node 26 read special characters in `.env`? | `#` cuts the value off, also inside a word. Spaces at the ends are dropped. `$` stays. In single quotes everything stays but a single quote                |

## Tests

| AC      | Test                                  | What it does                                                                                                                                                                                                                                                       |
| ------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| AC-11.1 | `test/auth/initial-admin.int-spec.ts` | Start with `Admin@Example.com` between two spaces: one row with the normalized email; a login gives a token with the role admin; one `info` line                                                                                                                   |
| AC-11.2 | `test/auth/initial-admin.int-spec.ts` | Start twice with different passwords: the row is equal in every column, the old password works, the new one gets 401, no new line at `warn` or above. Then start with another email: a second admin, and the first row is still equal                              |
| AC-11.3 | `test/auth/initial-admin.int-spec.ts` | Register the email first, then start with it configured: the row is equal in every column, the customer still logs in, exactly one `warn` line                                                                                                                     |
| AC-11.4 | `test/auth/initial-admin.int-spec.ts` | Start 5 at once on an empty table: one row, one "created", no line at `warn` or above (SC-002)                                                                                                                                                                     |
| AC-11.5 | `test/auth/initial-admin.int-spec.ts` | Start on a closed port: liveness answers 200, exactly one `error` line about the admin. Then start on the real database: the admin can log in                                                                                                                      |
| AC-11.6 | `test/auth/initial-admin.int-spec.ts` | Start without the variables: no row, readiness answers 200. With an admin from an earlier start: the row is equal. The unit test checks that `initialAdmin` is not there                                                                                           |
| AC-11.7 | `src/config/env.schema.spec.ts`       | Each variable alone, each of them empty, a text that is no email, 7 and 129 characters: refused with the name and without the value, also together with a wrong port in one error. 8 and 128 characters are accepted. The placeholder of `.env.example` is refused |

- The last test of the integration file searches its whole log for every email address, as it was configured and as it is stored, every password, and `$argon2` (SC-003).
- The database is real in every integration test but the first half of AC-11.5, which needs a port where nothing listens.
- NestJS keeps the logger of the first API of a process, so every API of the file logs to one place. Each test looks only at the lines that came after it began.
- **The test of AC-11.4 must be able to fail**: it is tried once with a look-up before an ordinary insert.
- A database without tables takes the same path as one that is down. It was checked by hand (see above) and has no test of its own.

## Project Structure

```text
apps/api/.env.example                          # + the two variables, commented out
apps/api/src/
├── auth/
│   ├── auth.module.ts                         # + the seeder
│   └── initial-admin.seeder.ts
├── users/users.repository.ts                  # + createIfAbsent
├── config/env.schema.ts                       # + the two variables, .spec.ts
└── common/validation/validation-messages.ts   # + one text
apps/api/test/
├── support/app.ts                             # + an admin to configure; removes the variables otherwise
└── auth/initial-admin.int-spec.ts
README.md                                      # the two variables, and how to get an admin
docs/tasks.md
```

CI does not change: the job for the contract starts the API without an admin until TASK-013.

## Changes to the old code

1. **The rules come from `RegisterRequestSchema`.** The old configuration repeated them with its own error texts and left the email for the seeder to normalize.
2. **The tests read the role from the access token**, not from `GET /users/me`, so this story does not need TASK-009.
3. **AC-11.4 gets a test.** The old code handled instances that start together, but no test showed it.
4. **One test file instead of two.** The old tests for a database that is down had a file of their own to read their log.
5. **The column is `password`**, as TASK-007 decided.
6. **Left for TASK-013**: logging in as this admin in the contract check, in CI and in `tests/repo/contract.check.ts`.

## Risks

- **The password stays in the configuration** of the running API. After the first start both variables can go; the README says so.
- **The first start happens without a working database**, and someone registers the configured address before the restart. They get a customer account like everyone, and the operator gets the warning of AC-11.3. Nothing is public before Phase 8.
- **Two admins by mistake**, when an operator corrects a typo in the email after the first start. The account with the typo stays an admin. TASK-010 can take the role away, and the README says to look twice.
