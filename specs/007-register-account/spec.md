# Feature Specification: US-07 Register an account

**Task**: TASK-007, on the branch `feature/007`

**Created**: 2026-12-24

**Status**: Draft

**Phase design**: none; Phase 0 has no design document. How passwords are hashed is decided in [ADR 0004](../../docs/adr/0004-authentication-tokens-and-password-hashing.md).

**Input**: "Register an account" ([docs/tasks.md](../../docs/tasks.md)), written from the row of TASK-007 in [the old task file of feature 002](../002-user-auth/tasks.md).

## Context

StagePass has no users yet. Every later feature acts for someone: a customer holds seats, an organizer creates events, an admin runs the platform. This story lets a visitor create an account, and stores the password in a way that nobody can read back. Logging in with that account is the next story (TASK-008).

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Register an account

As a visitor, I want to create an account with my email address and a password, so that I can later log in and buy tickets.

**Independent Test**: Register a new email address and see the account in the answer. Register the same address again, and send invalid input: each is refused with an error that says why, and no other account exists.

**Acceptance Scenarios**:

"An error" below means an answer in the format of [feature 006](../006-error-format/spec.md) (its FR-001).

1. **AC-07.1** **Given** no account exists for `ana@example.com`, **When** I register with that email and a valid password, **Then** an account with the role `customer` is created, and I receive status 201 with exactly its ID, email and role. I am not logged in: the answer has no token.
2. **AC-07.2** **Given** an account exists for `ana@example.com`, **When** anyone registers with that address, or with one that differs only in upper and lower case or in spaces around it (` Ana@Example.com`), **Then** they receive an error with status 409 and code `EMAIL_ALREADY_REGISTERED`, no second account is created and the first one does not change.
3. **AC-07.3** **Given** a registration with a missing field, an invalid email address, or a password shorter than 8 or longer than 128 characters, **When** I send it, **Then** I receive an error with status 400 and code `VALIDATION_FAILED` that names every invalid field, the answer repeats nothing I typed into them, no password is hashed and no account is created.
4. **AC-07.4** **Given** an otherwise valid registration that also has a field the operation does not know, such as `role: admin`, **When** I send it, **Then** I receive an error with status 400 and code `VALIDATION_FAILED` that names this field, and no account is created.
5. **AC-07.5** **Given** two accounts registered with the same password, **When** someone looks at the stored accounts, the log and the answers, **Then** each account holds only a salted hash, the two hashes differ, and neither the password nor a hash is in any log line or answer. This also holds when the database refuses to store the account.
6. **AC-07.6** **Given** no account exists for an email, **When** 20 registrations for it arrive at the same moment, **Then** exactly one receives 201, the other 19 receive 409 `EMAIL_ALREADY_REGISTERED`, and one account exists.
7. **AC-07.7** **Given** a password with accents, such as `mật khẩu 1`, that one device sends as single characters and another as letters followed by separate accents, **When** an account is registered with either form, **Then** the stored hash matches both forms.

### Edge Cases

- **Several mistakes at once**: every invalid or unknown field is named in one answer (AC-07.3, AC-07.4). If the email is also taken, the answer is still 400 and does not mention that.
- **Very long input** (such as a password of 10,000 characters): refused as in AC-07.3 before anything is hashed. A body over 100 KB is refused as in AC-06.3.
- **Spaces in a password** belong to it, also at the start and the end.
- **How characters are counted**: an emoji is one character. An accent that a device sends separately counts as one more. Known limit: a text with accents that is close to 8 or 128 characters can be accepted from one device and refused from another.
- **Unusual email addresses**: accented or other non-English letters, quotes, and signs such as `!` or `/` before the `@` are refused as invalid. `+`, `'`, `-`, `_` and dots are accepted, and so is the `xn--` form of an international domain.
- **The database cannot be reached**: status 500 with code `INTERNAL_ERROR`, and no account is created.
- **The database answers too late** (after 5 seconds): status 500, but the account may still be stored afterwards. A second try then receives 409 and the visitor can log in. There are never two accounts.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: The system MUST let a visitor register with an email address and a password. Every account that is created this way gets the role `customer`, and a request that asks for a role is refused. Registering MUST NOT log the visitor in (AC-07.1, AC-07.4).
- **FR-002**: Email addresses MUST be unique. They are compared, stored and returned in lower case and without spaces around them, and the database guarantees the uniqueness, also for registrations at the same moment (AC-07.2, AC-07.6).
- **FR-003**: An email address MUST be valid and at most 254 characters long after the spaces around it are removed, and at most 320 as sent. A password MUST be 8 to 128 characters long, counted as sent. There are no other rules for a password (AC-07.3).
- **FR-004**: A password MUST be stored only as a slow, salted hash that cannot be turned back into the password. Two Unicode forms of the same text MUST count as the same password (AC-07.5, AC-07.7).
- **FR-005**: Passwords and their hashes MUST NOT appear in a log line or an answer, also not through an error of the database. As a safety net, the logger MUST hide the value of any field called `password`, which is also the name of the column that holds the hash (AC-07.5).
- **FR-006**: This story adds one code to those of feature 006 (AC-07.2):

  | Code                       | Status | Meaning                                   |
  | -------------------------- | ------ | ----------------------------------------- |
  | `EMAIL_ALREADY_REGISTERED` | 409    | An account with this email address exists |

### Key Entities

- **User account**: a person who can log in. It has an ID, a unique email address, a password hash, exactly one role, and the times it was created and last changed.
- **Role**: `customer`, `organizer` or `admin` ([mission](../mission.md)). This story only ever gives `customer`.

## Success Criteria _(mandatory)_

- **SC-001**: Of 20 registrations for the same email at the same moment, exactly 1 succeeds, every time the test runs.
- **SC-002**: The logs and answers of all registrations in the test suite contain 0 of the test passwords and 0 stored hashes.
- **SC-003**: With an empty database and the README, a developer creates their first account with one request.

## Out of Scope

- Logging in, tokens and sessions: TASK-008 and TASK-012. Seeing your own account: TASK-009.
- Accounts with the role `organizer` or `admin`: TASK-010 and TASK-011.
- Giving everyone who registers the same answer and sending the rest by email: a story of Phase 4, when the platform can send email. It replaces AC-07.1 and AC-07.2. An account can then log in only after its email address is confirmed, because otherwise a try to log in would tell what the answer hides. The registration page of Phase 3 should expect this change.
- Resetting or changing a password. This has no task yet and needs email too.
- Limiting how often someone can register: Phase 2, together with Redis.
- A password that a caller puts in the address, such as `/auth/register?password=…`: the request line logs the address as it was sent. TASK-013 decides about it, as in feature 006.
- A registration page: Phase 3.

## Assumptions

- **The 409 of AC-07.2 is temporary.** It tells anyone who asks that an email address has an account. The owner decided on 2026-12-24 to keep it for now and to replace it in Phase 4 as described under "Out of Scope". Nothing is public before Phase 8, and without email a visitor whose address is taken would not learn why they cannot log in.
- The rule for lengths, counted as sent, is the owner's decision of 2026-12-22 for feature 002 and does not change here.

## Where this comes from

The items are in `specs/002-user-auth/spec.md`, in the version of the branch `feature/002-impl`.

| Here               | Old item                                                                                                                             |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| AC-07.1 to AC-07.4 | AC-02.1 to AC-02.4, with the codes of feature 006                                                                                    |
| AC-07.5            | AC-02.5, and FR-005 for passwords, including errors of the database                                                                  |
| AC-07.6            | SC-005, and the edge case "two registrations for the same email at the same moment"                                                  |
| AC-07.7            | FR-004, and the edge case "one password in two Unicode forms". Logging in with both forms follows in TASK-008                        |
| FR-001 to FR-005   | FR-001 to FR-005, only the parts about registration and passwords. The rule that answers with tokens are not cached goes to TASK-008 |
| –                  | FR-022 (contract first) and FR-023 (every criterion has a test) are rules of the constitution and are not repeated                   |

Nothing of the row of TASK-007 is left out. New here are the edge cases about counting, unusual addresses and a database that answers too late.
