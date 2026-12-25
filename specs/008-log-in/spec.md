# Feature Specification: US-08 Log in

**Task**: TASK-008, on the branch `feature/008`

**Created**: 2026-12-24

**Status**: Draft

**Phase design**: none; Phase 0 has no design document. Tokens and sessions are decided in [ADR 0004](../../docs/adr/0004-authentication-tokens-and-password-hashing.md).

**Input**: "Log in" ([docs/tasks.md](../../docs/tasks.md)), written from the row of TASK-008 in [the old task file of feature 002](../002-user-auth/tasks.md).

## Context

A visitor can create an account (TASK-007) but not use it yet. This story lets them prove who they are and get the tokens that every later request needs. It is also where attackers try passwords, so a refused login must tell them nothing, and every attempt must leave a trace in the log.

Nothing accepts the tokens yet: the access token gets its first use in TASK-009, the refresh token in TASK-012.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Log in

As a registered user, I want to log in with my email address and password, so that StagePass knows who I am on my next requests.

**Independent Test**: Register an account and log in with it: the answer has two tokens and the times they end. Log in with a wrong password and with an unknown email: both get the same error, and the log has one event for each attempt.

**Acceptance Scenarios**:

"An error" below means an answer in the format of [feature 006](../006-error-format/spec.md) (its FR-001).

1. **AC-08.1** **Given** an account for `ana@example.com`, **When** I log in with its password and the email in any upper or lower case, with or without spaces around it, **Then** I receive status 200 with exactly an access token, its type `Bearer`, the time it expires (15 minutes from now), a refresh token, and the time my session ends (7 days from now). The access token is signed and names my account, my role and this session.
2. **AC-08.2** **Given** an account for `ana@example.com`, **When** someone logs in with a wrong password or with an email that has no account, **Then** both receive the same error with status 401 and code `INVALID_CREDENTIALS`, in which only the correlation ID differs. No session starts. In both cases one password is checked against a hash, so the time does not tell them apart either.
3. **AC-08.3** **Given** a login with a missing or empty field, a text that is no email address, a password longer than 128 characters, an email longer than 320, or a field the operation does not know, **When** I send it, **Then** I receive an error with status 400 and code `VALIDATION_FAILED` that names every invalid field, the answer repeats nothing I typed into them, and no password is checked.
4. **AC-08.4** **Given** an account whose password has accents, such as `mật khẩu 1`, **When** I log in from a device that sends the accents in another form than the one I registered with, **Then** I am logged in.
5. **AC-08.5** **Given** successful and refused logins, **When** someone looks at the stored sessions, the log and the answers, **Then** the database holds only a digest of each refresh token and no access token, no log line holds a password, a token or an email address, and the answer with the tokens forbids caches to store it. This also holds when the database refuses to store the session; then no part of the session is stored.
6. **AC-08.6** **Given** any log level, **When** a login succeeds or is refused as in AC-08.2, **Then** exactly one security event is written with its name, its outcome and the correlation ID of the request. A success also has the ID of the account and of the session; a refusal has the reason (`wrong_password` or `unknown_email`), and for a wrong password the ID of the account.
7. **AC-08.7** **Given** the secret that signs access tokens is missing or shorter than 32 characters, **When** an operator starts the API, **Then** it does not start, and the error names the variable `JWT_ACCESS_SECRET` but never shows its value.

### Edge Cases

- **Logging in again**, or on a second device, starts another session. The ones before it stay as they are.
- **A password shorter than 8 characters** cannot belong to an account. It gets the 401 of AC-08.2, not a 400.
- **An email that Postgres cannot store**, such as one with a NUL character, is no email address and gets the 400 of AC-08.3.
- **Several mistakes at once**: every invalid or unknown field is named in one answer (AC-08.3).
- **A request that is refused as invalid** (AC-08.3) writes no security event. It has its request line, like every request.
- **The database cannot be reached, or answers too late**: status 500 with code `INTERNAL_ERROR`, no tokens, and no security event. The error is in the log. The requests that come after it are not affected.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: The system MUST let a user log in with email address and password. A login MUST start a session and return an access token that is valid for 15 minutes and a refresh token of that session (AC-08.1).
- **FR-002**: The email address MUST be compared as registration stores it: in lower case and without spaces around it. The password MUST match in every Unicode form of the same text (AC-08.1, AC-08.4).
- **FR-003**: A session MUST end 7 days after the login that started it (AC-08.1).
- **FR-004**: Refused logins MUST NOT reveal whether an email address has an account, neither in the answer nor by skipping the check of the password (AC-08.2).
- **FR-005**: Passwords, tokens and email addresses MUST NOT appear in a log line, and tokens MUST NOT appear in any answer but the one to a successful login, which MUST forbid caches to store it. As a safety net, the logger MUST hide the value of a field called `accessToken` or `refreshToken` at the top level of a log line and one level down (AC-08.5).
- **FR-006**: A refresh token MUST be random and impossible to guess, and MUST be stored only as a digest that cannot be turned back into the token (AC-08.5).
- **FR-007**: The system MUST write one structured security event for each successful login and for each one that is refused with 401, whatever log level is configured. These events are only log lines; there is no store to query them (AC-08.6).
- **FR-008**: The secret that signs access tokens MUST come from the configuration, MUST have at least 32 characters, and MUST be checked at start-up. The example configuration MUST NOT hold a secret that works (AC-08.7).
- **FR-009**: This story adds one code to those of features 006 and 007 (AC-08.2):

  | Code                  | Status | Meaning                                                         |
  | --------------------- | ------ | --------------------------------------------------------------- |
  | `INVALID_CREDENTIALS` | 401    | The email or the password is wrong; the answer never says which |

### Key Entities

- **Session**: one login of one user on one device. It belongs to one user account and has the time it started and the time it ends.
- **Access token**: proves for 15 minutes who is calling, with which role and in which session. The server signs it and does not store it.
- **Refresh token**: belongs to one session and will get a new access token without a password (TASK-012). The server stores only its digest.

## Success Criteria _(mandatory)_

- **SC-001**: With the README, a developer registers and logs in with two requests in under a minute.
- **SC-002**: The answers to a wrong password and an unknown email are equal in status and in every field but the correlation ID.
- **SC-003**: The log of all logins in the test suite contains 0 of the passwords, tokens and email addresses that were used.

## Out of Scope

- Using the access token, and refusing calls without one: TASK-009.
- Getting a new access token with the refresh token, ending a session, and noticing a refresh token that is used twice: TASK-012.
- Ending all sessions of an account at once: TASK-020.
- Refusing the login of a disabled account: TASK-019.
- Measuring 50 logins at once: TASK-013.
- Limiting how often someone can try a password: Phase 2, together with Redis. Until then, only the cost of a hash slows an attacker down. Nothing is public before Phase 8.
- Deleting sessions that have ended: Phase 2, together with scheduled jobs.
- Resetting a forgotten password. This has no task yet and needs email.
- A password or token that a caller puts in the address, such as `/auth/login?password=…`: the request line logs the address as it was sent. TASK-013 decides about it, as in features 006 and 007.
- A login page: Phase 3.

## Assumptions

- The lifetimes of 15 minutes and 7 days are the owner's decision of 2026-12-12 for feature 002 and do not change here.
- **The refresh token is part of this answer although nothing accepts it before TASK-012.** The answer then does not change when TASK-012 comes, and [the old task file](../002-user-auth/tasks.md) splits the work this way.
- Registering still tells whether an email address has an account (AC-07.2). FR-004 is worth having anyway: that answer goes away in Phase 4, and this one must not take its place.

## Where this comes from

The items are in `specs/002-user-auth/spec.md`, in the version of the branch `feature/002-impl`.

| Here    | Old item                                                                                                                                              |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-08.1 | AC-02.6, FR-006, and the 7 days of FR-019 as far as a login sets them                                                                                 |
| AC-08.2 | AC-02.7, FR-007, SC-006, and the equal cost from the old research (R13)                                                                               |
| AC-08.3 | The limits of the old contract, which had no criterion. That a text that is no email address gets a 400 is the owner's decision of 2026-12-25         |
| AC-08.4 | FR-004 for logins, and the edge case "one password in two Unicode forms"                                                                              |
| AC-08.5 | FR-005 for tokens and caching. The digest of AC-02.26 comes with the table that this story creates; TASK-012 keeps the criterion for refreshed tokens |
| AC-08.6 | AC-02.27 and FR-024 for logins                                                                                                                        |
| AC-08.7 | FR-009                                                                                                                                                |
| SC-001  | SC-001                                                                                                                                                |

Nothing of the row of TASK-008 is left out.
