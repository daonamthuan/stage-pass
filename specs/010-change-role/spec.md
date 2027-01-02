# Feature Specification: US-10 Let an admin change a role

**Task**: TASK-010, on the branch `feature/010`

**Created**: 2026-12-26

**Status**: Draft

**Phase design**: none; Phase 0 has no design document. How long a token keeps an old role is decided in [ADR 0004](../../docs/adr/0004-authentication-tokens-and-password-hashing.md). [The design of Phase 1](../../docs/design/phase-1.md#5-api-rules) uses the role check of this story for creating events and for holding seats.

**Input**: "Let an admin change a role" ([docs/tasks.md](../../docs/tasks.md)), written from the row of TASK-010 in [the old task file of feature 002](../002-user-auth/tasks.md).

## Context

Everyone who registers becomes a customer (TASK-007), and nothing can change that yet, so StagePass has no organizers. The API also knows the role of every caller (TASK-009) but never looks at it.

This story lets an admin give an account another role. It is the first operation that not everyone may use, so it brings the check of the role with it. Creating an event (TASK-025) and holding a seat (TASK-026) use the same check.

Whoever can change roles can do everything, so two things must never happen: that StagePass is left without an admin, and that someone who lost the admin role uses an old token to take it back.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Change a role

As an admin, I want to change the role of an account, so that organizers can start to work without anyone touching the database.

**Independent Test**: As an admin, make a customer an organizer: the answer shows the new role, and so does the next login of that account. Try the same as a customer: 403, and nothing changes. As the only admin, try to become a customer: 409, and you are still an admin.

**Acceptance Scenarios**:

"An error" below means an answer in the format of [feature 006](../006-error-format/spec.md) (its FR-001).

1. **AC-10.1** **Given** I am an admin, **When** I set the role of an account to `customer`, `organizer` or `admin`, **Then** I receive status 200 with exactly its ID, email and new role, and the new role is stored. If the account has that role already, I receive the same answer and nothing changes.
2. **AC-10.2** **Given** an operation that only some roles may use, **When** someone calls it with a valid token that names another role, **Then** they receive an error with status 403 and code `FORBIDDEN`, and the operation does not run. A caller whose token names one of its roles gets through. Changing a role is such an operation, for admins only, also when someone wants to change their own role.
3. **AC-10.3** **Given** an admin changed Ana's role, **When** Ana logs in the next time, **Then** her new access token names the new role and opens what that role may use. An access token she got before the change keeps the old role until it expires, at most 15 minutes after it was issued.
4. **AC-10.4** **Given** I am the only admin, **When** I give myself another role, **Then** I receive an error with status 409 and code `LAST_ADMIN`, and I am still an admin. **Given** there are exactly two admins, **When** at the same moment both step down, or each takes the role from the other, **Then** exactly one of the two requests succeeds and one admin is left.
5. **AC-10.5** **Given** my admin role was taken away, **When** I use an access token from before that to change the role of any account, also my own, **Then** I receive the error of AC-10.2 and nothing changes.
6. **AC-10.6** **Given** I am an admin, **When** I name an account that does not exist, **Then** I receive an error with status 404 and code `NOT_FOUND`. **When** the ID is not valid, the role is missing or does not exist, or the body has a field that the operation does not know, **Then** I receive an error with status 400 and code `VALIDATION_FAILED` that names every invalid field. In all these cases nothing changes.
7. **AC-10.7** **Given** any log level, **When** a role changes, **Then** exactly one security event is written with its name, its outcome, the correlation ID of the request, the ID of the admin, the ID of the account, the old role and the new role. It holds no password, token or email address. A request that is refused or changes nothing writes no such event.

### Edge Cases

- **An admin steps down while another admin remains**: allowed. Their old token cannot change roles any more (AC-10.5).
- **A caller who may not change roles sends an invalid role or an unknown account**: 403, not 400 or 404, so they learn nothing about accounts. This also holds for a former admin who names an unknown account.
- **An admin's token whose account does not exist any more**: 403, like a former admin (_superseded by [feature 048](../048-refuse-ended-session/spec.md): 401, because its session is gone too_). Nothing in StagePass deletes accounts yet.
- **An operation that names no role** is open to every logged-in user, as seeing your own account is.
- **The ID in upper case** names the same account.
- **An invalid ID and an invalid body in one request**: one error with status 400, which names the ID or the invalid fields of the body, not both.
- **The user logs in at the moment of the change**: their token has the old or the new role. With the old one, AC-10.3 holds as for any token from before the change.
- **An organizer loses the role**: their events stay as they are. For at most 15 minutes, their old token can still do what an organizer may do.
- **The database cannot be reached, or answers too late**: status 500 with code `INTERNAL_ERROR`, the role stays, and no security event is written. Sending the same request again is safe.
- **The connection to the database breaks at the very moment the change is stored**: the admin may get the same 500 although the role has changed. This is the only case in which a change has no security event (AC-10.7).

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: The system MUST let admins set the role of any account, also of another admin and their own, to `customer`, `organizer` or `admin`. The account is named by its ID (AC-10.1).
- **FR-002**: An operation MUST be able to name one or more roles that may use it, and MUST refuse every other caller before it does anything (AC-10.2).
- **FR-003**: The role of the caller MUST come from the verified token, never from anything else in the request (AC-10.2).
- **FR-004**: A new role MUST count from the next login on. Tokens from before the change keep the old role until they expire (AC-10.3).
- **FR-005**: The system MUST refuse every role change that would leave no admin. This MUST also hold when several requests arrive at the same moment, and when several instances of the API run (AC-10.4).
- **FR-006**: To change a role, the caller MUST also be an admin in the stored accounts at that moment. The token alone is not enough, because this change outlives the token (AC-10.5).
- **FR-007**: An unknown account, an invalid ID, an unknown role and an unknown field MUST be refused without changing anything (AC-10.6).
- **FR-008**: The system MUST write one structured security event for each role change, whatever log level is configured. These events are only log lines; there is no store to query them (AC-10.7).
- **FR-009**: This story adds two codes to those of features 006 to 009 (AC-10.2, AC-10.4):

  | Code         | Status | Meaning                                                      |
  | ------------ | ------ | ------------------------------------------------------------ |
  | `FORBIDDEN`  | 403    | The caller is logged in, but their role may not do this      |
  | `LAST_ADMIN` | 409    | The change would leave no admin; make someone an admin first |

### Key Entities

- **Role**: `customer`, `organizer` or `admin`. An account has exactly one.
- **User account**: as in [feature 007](../007-register-account/spec.md). This story changes its role and nothing else.

## Success Criteria _(mandatory)_

- **SC-001**: With the README, a developer who has an admin account makes another account an organizer in under a minute.
- **SC-002**: In the test suite, 100% of the calls with a role that an operation does not name are refused with `FORBIDDEN`, and none of these operations runs.
- **SC-003**: After every pair of simultaneous changes in the test suite, exactly one admin is left.

## Out of Scope

- Creating the first admin: TASK-011. Until it is merged, a developer sets the first admin in the local database by hand.
- Listing or searching accounts. An admin gets the ID from the user, who sees it in their own account. This has no task yet.
- The new role after refreshing: TASK-012 brings the refresh.
- Ending access tokens at the moment of the change. ADR 0004 accepts the 15 minutes; Redis can close this window in Phase 2 if it is needed.
- Disabling an account: TASK-019. Logging someone out everywhere: TASK-020.
- A security event for a refused attempt. The request line shows the 403 or 409 with its correlation ID.
- Telling the user that their role changed. Email arrives in Phase 4.
- A page for admins. They use the API, as the roadmap says.

## Assumptions

- The 15 minutes, and that an admin gets the ID from the user, are the owner's decisions of 2026-12-12 for feature 002 and do not change here.
- **Admins are equal**: every admin can take the role from every other one, as long as one is left.
- **An admin is no organizer and no customer.** An operation that names only `organizer` refuses admins too, as the design of Phase 1 says. So AC-10.2 has no exception for admins.

## Where this comes from

The items are in `specs/002-user-auth/spec.md`, in the version of the branch `feature/002-impl`.

| Here    | Old item                                                                                                                                    |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-10.1 | AC-02.14, FR-013. What happens when the account has the role already comes from the old research (R8) and had no criterion                  |
| AC-10.2 | AC-02.11, AC-02.12, FR-011, SC-003                                                                                                          |
| AC-10.3 | AC-02.15 and FR-014, without the refresh, which TASK-012 brings                                                                             |
| AC-10.4 | AC-02.16, FR-015, and the two admins of AC-02.28 who demote each other. That two admins step down at once was only in the old test plan     |
| AC-10.5 | AC-02.28, and the check of the stored account in FR-013                                                                                     |
| AC-10.6 | AC-02.17. The invalid ID and the unknown field come from the old contract and had no criterion                                              |
| AC-10.7 | AC-02.27 and FR-024 for role changes. That a request without a change writes no event comes from the old research (R8) and had no criterion |

Nothing of the row of TASK-010 is left out.
