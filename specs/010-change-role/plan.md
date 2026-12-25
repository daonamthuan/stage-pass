# Implementation Plan: US-10 Let an admin change a role

**Branch**: `feature/010` | **Date**: 2026-12-26 | **Spec**: [spec.md](spec.md)

## Summary

`PUT /users/{userId}/role` gives an account another role. Two parts come with it:

- **The role check.** An operation names its roles with `@Roles('admin')`, and a second global guard compares them with the role in the token.
- **The protection of the last admin.** Role changes run one after the other, behind a lock in Postgres. The rule "one admin is left" and "the caller is still an admin" are checked behind that lock, in the transaction that writes the role.

[ADR 0004](../../docs/adr/0004-authentication-tokens-and-password-hashing.md) gets both decisions in the spec commit, because later stories have to follow them.

The code comes from `feature/002-impl` and is adapted where "Changes to the old code" says so.

## Technical Context

**Language/Version**: TypeScript 6.0 on Node.js 26

**Primary Dependencies**: NestJS 12.6, Prisma 7.10, Zod 4. Nothing new.

**Storage**: PostgreSQL 18, the table `users`. No migration.

**Testing**: Jest 30, Supertest 7, Testcontainers 12

**Constraints**: the role check never touches the database (ADR 0004). Only changing a role reads the caller's account.

**Scale/Scope**: about 18 files and 660 added lines, about 85 of them for the contract, 190 for code and 385 for tests. That is inside the size guide of 30 files and 800 lines.

## Constitution Check

| Principle                           | Result | Why                                                                                                                                                           |
| ----------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I. Spec first                       | ✅     | No code before gate 1. "What was checked" used SQL in a throwaway database.                                                                                   |
| II. Contract-first                  | ✅     | The operation goes into the shared contract first. The request schema and the answer are tied to the generated types.                                         |
| III. Every AC is tested             | ✅     | See "Tests". The two requests at the same moment run against a real Postgres.                                                                                 |
| IV. Correctness before performance  | ✅     | Role changes wait for each other. They are rare, so this costs nothing.                                                                                       |
| V. Evolve in stages                 | ✅     | Postgres only, nothing new. The decorator stays with the operations when the guard moves to the API gateway in Phase 5.                                       |
| VI, VII. State machines, messaging  | –      | None in this story.                                                                                                                                           |
| VIII. Observability is part of done | ⚠️     | Every change has a security event, every refusal its request line, both with the correlation ID. No traces or metrics yet: see Complexity Tracking.           |
| IX. Simplicity                      | ✅     | One decorator, one guard and one transaction. No list of accounts and no page for admins.                                                                     |
| Security                            | ✅     | Roles are checked on the server. The one operation that gives out rights also checks the stored account. No `Idempotency-Key`: this is no booking or payment. |

### Complexity Tracking

| Deviation                                                                          | Why                                                                                              | Simpler alternative rejected because                                       |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| Principle VIII: no traces or metrics, only structured logs with the correlation ID | The roadmap brings OpenTelemetry, Prometheus and Grafana in Phase 7, as in the stories before it | Adding them now would bring in technology ahead of its phase (Principle V) |

## Design

### The role check

A later module needs one line:

```ts
@Roles('organizer')
@Post()
```

- `@Roles()` is in `common/access/`, next to `@Public()` and `@CurrentUser()`, so `events` and `booking` don't depend on `auth`. Like `@Public()` it goes on one operation, not on a controller. It takes at least one role; an empty list does not compile.
- `RolesGuard` is in `auth/`, next to `AccessTokenGuard`, and is registered after it as `APP_GUARD`. NestJS runs global guards in that order, so the caller is known when it runs. Without a caller, only possible with `@Public()` on the same operation, it throws like `@CurrentUser()`: the mistake is a 500 in the first test, and the operation stays closed.
- An operation without `@Roles()` lets every logged-in user through.
- A refusal is the new `ForbiddenException`. It does not say which role would be needed.

Both guards run before the parameters are read. So a caller with the wrong role gets 403 also for an invalid ID or body, and no query is made.

### From a request to the new role

1. `AccessTokenGuard`, then `RolesGuard` with `admin`.
2. `ZodValidationPipe` checks the ID and the body: a strict object with a known role. All texts for it exist already.
3. `UsersService.changeRole` calls `UsersRepository.changeRole`, which does everything in one transaction:

   | Step | What happens                                        | Otherwise                                       |
   | ---- | --------------------------------------------------- | ----------------------------------------------- |
   | 1    | Take the lock for role changes                      | Wait                                            |
   | 2    | Read the caller: still an admin?                    | 403 `FORBIDDEN` (AC-10.5)                       |
   | 3    | Read the account: does it exist?                    | 404 `NOT_FOUND`                                 |
   | 4    | Does it have another role than the new one?         | Return it. Nothing is written, no event follows |
   | 5    | If an admin loses the role: is there another admin? | 409 `LAST_ADMIN`                                |
   | 6    | Write the role                                      | –                                               |

4. After the commit, the service writes the security event if the role is another one, and returns the account.

The rules are in the repository, because they are only true inside the transaction that writes. `create` there already turns a refusal of the database into an exception.

### How the database keeps one admin

Step 1 is `pg_advisory_xact_lock` with a fixed number. Postgres gives this lock to one transaction at a time, whichever instance of the API asks, and takes it back when the transaction ends, also if the instance crashes. So the second of two changes reads only after the first has committed. It finds a caller who is no admin any more (403), or no other admin (409).

- **The lock is a statement of its own.** Each statement sees what was committed when it started. If the lock and a read shared one statement, the read would still see the old roles.
- **The transaction asks for `READ COMMITTED` itself.** It is the default of Postgres, but an operator can change that. With `REPEATABLE READ`, the second change would keep reading the old roles after its wait, and no admin would be left. The tests run on a database with that default.
- **Waiting is limited.** Postgres ends a transaction after 4 seconds (TASK-021). The caller then gets a 500 and nothing has changed.
- **Only an admin's token gets as far as the lock**, so nobody else can keep the connections busy with waiting.
- **Every later write that can take an admin away must take the same lock**, for example disabling an account (TASK-019). Creating an admin (TASK-011) needs no lock.

Rejected:

- **Reading the number of admins without a lock**: both changes see two admins, and none is left (see "What was checked").
- **Locking the rows of all admins** (`SELECT … FOR UPDATE`): two changes can block each other until Postgres ends one with an error, and an account that is becoming an admin at that moment is missed.
- **The isolation level `SERIALIZABLE`**: Postgres ends one of the two with an error, and the API has to repeat it. More code for the same result.
- **A trigger in the database**: needs the same lock, and hides the rule from the code.

### The security event

`auth.role.changed`, with `outcome: success`, `adminId`, `userId`, `oldRole` and `newRole`, through the `SecurityEventLogger` of TASK-008, which no log level silences. `UsersModule` imports `SecurityEventsModule` for it.

## Contract

[contracts/openapi.yaml](contracts/openapi.yaml) adds `PUT /users/{userId}/role`, the schema `ChangeRoleRequest` and the shared answer `Forbidden`, which the operations of Phase 1 will use too. Nothing that exists changes.

`PUT`, because the request says what the role should be: sending it twice has the same result.

The contract check logs in as a customer, so it reaches the 401 and the 403 of this operation. The other answers are compared with the contract once TASK-013 logs in as an admin.

## What was checked

With SQL in a throwaway Postgres 18, no project code. In the first two rows, a third transaction held the rows of both admins until both changes were waiting.

| Question                                                      | Without a lock | Rows of the admins locked           | Advisory lock                    |
| ------------------------------------------------------------- | -------------- | ----------------------------------- | -------------------------------- |
| Two admins step down at once: what happens?                   | Both succeed   | One succeeds, the other: `deadlock` | One succeeds, the other: refused |
| How many admins are left?                                     | **0**          | 1                                   | 1                                |
| The only admin steps down while another account becomes admin | Not tried      | Refused, although two admins exist  | Succeeds, one admin is left      |

A change that waits for the lock longer than 4 seconds is ended by Postgres and changes nothing.

## Tests

| AC      | Test                                                                                    | What it does                                                                                                                                                                                                                                                                                                                    |
| ------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-10.1 | `test/users/change-role.int-spec.ts`                                                    | An admin sets each of the three roles: 200 with exactly ID, email and role, and the role is stored. The same role again: the same answer, and `updated_at` stays. The ID in upper case                                                                                                                                          |
| AC-10.2 | `test/auth/roles.int-spec.ts`, `test/users/change-role.int-spec.ts`                     | Operations of the test for one role, for two and for none, called with a token of each role and with another role in the body, the headers and the address: 403 and no run, or 200 (SC-002). A customer and an organizer who want to be admin: 403, also with an invalid body and an unknown account, and the stored roles stay |
| AC-10.3 | `test/users/change-role.int-spec.ts`                                                    | Ana becomes an organizer: her old token is refused by an operation for organizers, a new login opens it. She becomes a customer again: the token from that login still opens it, the next one does not                                                                                                                          |
| AC-10.4 | `test/users/change-role.int-spec.ts`                                                    | The only admin steps down: 409. Two admins at the same moment, both cases of the AC: one 200, the other 409 or 403, and one admin left (SC-003)                                                                                                                                                                                 |
| AC-10.5 | `test/users/change-role.int-spec.ts`                                                    | A former admin uses the old token for their own account, for another one, for an admin and for an unknown one: four times 403, and the stored roles stay. An admin's token whose account was deleted: 403                                                                                                                       |
| AC-10.6 | `test/users/change-role.int-spec.ts`                                                    | An unknown account: 404. An invalid ID, an unknown role, `Admin`, no role, another field: 400 with the name of the field, and the stored role stays. Invalid ID and body at once: one 400                                                                                                                                       |
| AC-10.7 | `test/users/change-role.int-spec.ts`, `test/auth/security-events-log-level.int-spec.ts` | A change writes one event with exactly the fields above; the same role again, a 403, a 404, a 400 and a 409 write none. The last test of the file searches its whole log for every password, token and email address. At `LOG_LEVEL=fatal` the event is still written                                                           |

- **The test of the same moment does not depend on luck.** The test locks the rows of both admins, sends both requests, waits until Postgres shows two waiting transactions, and lets go. Without our lock, both requests then succeed every time, as "What was checked" shows. It is written before the code and must fail first.
- **Several instances of the API** need no test of their own. The two requests use two connections, and Postgres cannot tell whether those belong to one instance or to two.
- `roles.int-spec.ts` needs no database: the test signs its own tokens, as `public-operations.int-spec.ts` does. So it also covers the edge case without one: an admin who changes a role gets 500 `INTERNAL_ERROR`, everyone else 403.
- `test/support/accounts.ts` gets a helper that logs in with a role. The stories of Phase 1 need it for organizers.
- The check of the public operations (AC-09.6) covers the new operation without a change.
- For the edge case of a database that stalls, `stalled-database.int-spec.ts` tests the limit that every transaction has. No test stalls a role change.

## Project Structure

```text
packages/contracts/openapi.yaml                # + PUT /users/{userId}/role
apps/api/src/
├── common/
│   ├── access/roles.decorator.ts
│   ├── errors/problem.exception.ts            # + ForbiddenException, LastAdminException
│   └── security-events/security-event.logger.ts   # + roleChanged
├── auth/
│   ├── roles.guard.ts
│   └── auth.module.ts                         # + the second APP_GUARD
└── users/
    ├── users.controller.ts                    # + changeRole
    ├── users.schemas.ts
    ├── users.service.ts                       # + changeRole
    ├── users.repository.ts                    # + changeRole
    └── users.module.ts                        # + SecurityEventsModule
apps/api/test/
├── support/accounts.ts                        # + log in with a role
├── support/log-capture.ts                     # + the events of a request, from login.int-spec.ts
├── auth/login.int-spec.ts                     # uses it
├── auth/roles.int-spec.ts
├── auth/security-events-log-level.int-spec.ts # + a role change
└── users/change-role.int-spec.ts
README.md
docs/adr/0004-…                                # with the spec
```

## Changes to the old code

1. **`@Roles()` is in `common/access`** and only on operations, as TASK-009 decided for the other decorators.
2. **`@Roles()` together with `@Public()`** is a 500, not a 403, like `@CurrentUser()` on a public operation.
3. **The event says `adminId`** instead of `actorId`. Only admins change roles.
4. **`Role` comes from Prisma**, as in the rest of the code on `main`. The old `users/role.ts` is not needed.
5. **The two admins at the same moment**: the old test sent both requests at once in five rounds and hoped that they met. The new one makes sure of it.
6. **No unit test of the guard and of the schemas.** The integration tests cover the same cases with the real API.
7. **Left for its own story**: the new role after refreshing (TASK-012).

## When the code starts

"Create the first admin from configuration" (TASK-011) changes `auth.module.ts` and `users.repository.ts` too. The project rules allow code for only one task in a module at a time.

- **While the code of TASK-011 is being written and not merged, this story waits.** After gate 1 and before the first line of code, check the branch `feature/011` and its pull request. If TASK-011 has started, tell the owner and wait for the merge.
- **If neither has started, this story should go first**: creating events, holding seats and staying logged in all wait for it.
- `validation-messages.ts`, which TASK-011 changes as well, stays as it is here.

"See the seat map of an event" (TASK-024) changes the contract and `docs/tasks.md`, both only with additions.

## Risks

- **An operation that forgets `@Roles()`** lets every logged-in user through. Unlike a forgotten `@Public()`, this is the unsafe direction, and no check finds it. So every story with an operation for one role needs a criterion for the refusal, as TASK-025 and TASK-026 have to.
- **The connection breaks exactly while a change is committed.** The admin may get a 500 although the role is stored, and the event is missing; the spec lists this edge case. Sending the request again is safe but writes no event either, because nothing changes any more. Closing this gap needs the event in the same transaction, as the outbox of Phase 4 does for messages.
- **The contract check as an admin (TASK-013)** will really change roles, also those of the accounts it made itself. It needs a database that can be thrown away, as the README already says.
- **Someone changes roles with SQL.** The protection of the last admin is in the API, not in the table.
