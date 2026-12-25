# Feature Specification: US-11 Create the first admin from configuration

**Task**: TASK-011, on the branch `feature/011`

**Created**: 2026-12-25

**Status**: Draft

**Phase design**: none; Phase 0 has no design document. How passwords are stored is decided in [ADR 0004](../../docs/adr/0004-authentication-tokens-and-password-hashing.md).

**Input**: "Create the first admin from configuration" ([docs/tasks.md](../../docs/tasks.md)), written from the row of TASK-011 in [the old task file of feature 002](../002-user-auth/tasks.md).

## Context

Everyone who registers becomes a customer (TASK-007), and only an admin will be able to change a role (TASK-010). So someone has to be the first admin, and today that takes a change in the database by hand. This story lets the operator name the first admin in the configuration of the API instead.

TASK-010 can be used on a real system only after this. TASK-013 and TASK-033 log in as this admin in their checks.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Create the first admin from configuration

As an operator, I want the API to create a first admin from its configuration when it starts, so that StagePass can be administered without anyone editing the database.

**Independent Test**: Start the API on an empty database with an email address and a password for the admin, and log in with them: the account is an admin. Start it again with another password: nothing has changed.

**Acceptance Scenarios**:

"The configured email" and "the configured password" below are the values of `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_PASSWORD`.

1. **AC-11.1** **Given** both are configured, the email in any upper or lower case, with or without spaces around it, and no account has that email, **When** the API starts, **Then** there is one account with it, whose role is admin. I can log in with the configured password as soon as the API answers requests, and the log says that the admin was created.
2. **AC-11.2** **Given** the account of the configured email is an admin, **When** the API starts again with the same or another configured password, **Then** the account is exactly as before, its old password still works, a different configured one does not, there is no second account, and the log has no warning about it.
3. **AC-11.3** **Given** the account of the configured email is not an admin, **When** the API starts, **Then** the account is exactly as before, the API works as usual, and the log has one warning that the account is not an admin and was not changed.
4. **AC-11.4** **Given** no account has the configured email, **When** several instances of the API start at the same moment, **Then** there is exactly one account with it, whose role is admin, and every instance starts without an error or a warning about it.
5. **AC-11.5** **Given** an admin is configured, **When** the API starts while the database cannot be used, **Then** the API still starts and its liveness check answers, and the log has one error that says the admin could not be checked and that a restart will try again. When it starts again and the database works, the admin is created as in AC-11.1.
6. **AC-11.6** **Given** neither of the two is configured, **When** the API starts, **Then** it works as usual, and no account is created.
7. **AC-11.7** **Given** only one of the two is configured, the email is no email address, or the password is shorter than 8 or longer than 128 characters, **When** an operator starts the API, **Then** it does not start, and the error names the variable that is missing or wrong, together with every other wrong variable, but never shows a value.

### Edge Cases

- **A variable that is set but empty** counts as configured, so it is refused as in AC-11.7. An operator who wants no admin leaves both out.
- **Removing both variables later** changes nothing: the account stays, and the password no longer has to be kept in the configuration.
- **Another configured email** later creates another admin, and the first one stays. This is also the way back in when the password of the only admin is lost.
- **Someone else registers the configured email first**, for example after a first start without a working database. They stay a customer (AC-11.3). The operator sees the warning and configures another email.
- **An admin who is no longer one**, because TASK-010 took the role away, is not made an admin again. Every start then writes the warning of AC-11.3.
- **The tables do not exist yet**, because nobody ran the migrations: the same as a database that cannot be used (AC-11.5).
- **The database hangs** instead of refusing: the API starts a few seconds later, after the time limits that every query has, and then behaves as in AC-11.5.
- **A password with accents** works at login in every Unicode form, as for every account (AC-08.4).

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: When the API starts, it MUST create an account with the configured email and password and the role admin if no account has that email. The email and the password MUST be checked and stored as for a registration, and the account MUST exist before the API answers its first request, unless it cannot be created (FR-004) (AC-11.1).
- **FR-002**: The start MUST NOT change an existing account, whatever its role or password (AC-11.2, AC-11.3).
- **FR-003**: The database itself MUST guarantee that instances that start at the same moment create one account together; looking for the account first is not enough (AC-11.4).
- **FR-004**: The API MUST start even if the admin cannot be created (AC-11.5).
- **FR-005**: The admin MUST be optional. The two variables MUST be configured together, MUST follow the rules of a registration, and MUST be checked at start-up with all the others (AC-11.6, AC-11.7). The example configuration MUST NOT hold a password that works.
- **FR-006**: The log MUST say when the admin was created, when the account is not an admin, and when the admin could not be checked. The email address, the password and its hash MUST NOT appear in any log line or start-up error (AC-11.1, AC-11.3, AC-11.5, AC-11.7).

### Key Entities

- **User account**: as in [feature 007](../007-register-account/spec.md). This story is the first that creates one with the role admin. It adds no field that marks the account as the first admin: afterwards it is an admin like every other.

## Success Criteria _(mandatory)_

- **SC-001**: With the README, an operator has a working admin after setting two variables and starting the API, without changing the database by hand.
- **SC-002**: Of 5 instances that start at the same moment, exactly 1 creates the account, and 0 log an error or a warning about it.
- **SC-003**: The log and the start-up errors of all tests of this story contain 0 of the configured emails and passwords, and 0 password hashes.

## Out of Scope

- Changing a role: TASK-010.
- Showing the role to its owner with `GET /users/me`: TASK-009. The tests here read the role from the access token.
- Checking the contract while logged in as this admin: TASK-013.
- Changing or resetting a password, also for this admin. This has no task yet.
- Trying again while the API runs. A restart does it.

## Assumptions

- **The start goes on without an admin** when the database cannot be used, and only a restart tries again. This follows AC-01.23, by which a dead database never stops the API. The old documents got the rule on `feature/002-impl` while the code was written, so the owner decides about it here for the first time.
- **A message in the log is an ordinary line**, at level `info` for "created", so `LOG_LEVEL=warn` hides it. It is not a security event of [feature 008](../008-log-in/spec.md), as those belong to a request.
- Whoever can change the configuration of the API can create an admin. They could already sign a token for any account, because the configuration also holds that secret.

## Where this comes from

The items are in `specs/002-user-auth/spec.md`, in the version of the branch `feature/002-impl`.

| Here            | Old item                                                                                              |
| --------------- | ----------------------------------------------------------------------------------------------------- |
| AC-11.1         | AC-02.18, FR-016                                                                                      |
| AC-11.2         | AC-02.19 for an admin                                                                                 |
| AC-11.3         | AC-02.19 for another role, and the edge case "belongs to an account that is not an admin"             |
| AC-11.4, SC-002 | The edge case "several API instances starting at the same moment", which had no criterion and no test |
| AC-11.5         | The edge case "the database cannot be used while the API starts"                                      |
| AC-11.6         | The assumption "if they are not configured, no admin is created and the API still starts"             |
| AC-11.7         | The rules of the old research (R10), which had no criterion                                           |
| FR-006, SC-003  | FR-005 and SC-004 of the old spec for this story; TASK-013 repeats the check over all actions         |

Nothing of the row of TASK-011 is left out.
