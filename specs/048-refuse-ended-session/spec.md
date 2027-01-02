# Feature Specification: US-48 Refuse changes once the session has ended

**Task**: TASK-048, on the branch `feature/048`

**Created**: 2027-01-02

**Status**: Draft

**Phase design**: none; Phase 0 has no design document. Tokens and sessions are decided in [ADR 0004](../../docs/adr/0004-authentication-tokens-and-password-hashing.md), which this story changes.

**Input**: The owner's decision of 2027-01-02: access tokens stay as they are, and the 15 minutes after a logout are accepted, but important operations must check the session.

## Context

Logging out ends a session at once, but the access tokens of that session went on working until they expired, for up to 15 minutes. ADR 0004 accepted this for every operation. Whoever had such a token could still hold seats or publish an event after the user had logged out everywhere, for example because a device was stolen. Seats held in that time stay held, because nothing frees them before Phase 2.

This story closes the gap where it does harm: an operation that changes something works only while the session is open. Reading keeps the 15 minutes. Disabling an account (TASK-019) ends all sessions of the account, so it gets the same protection from this story.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Refuse changes once the session has ended

As a user who has logged out, I want nobody to be able to change anything with what is left of my session, so that a stolen token does no harm after I have logged out.

**Independent Test**: Log in twice. Log out on one of the two. Holding a seat with the access token of that one gets 401 and the seat stays free. The same request with the access token of the other one holds the seat.

**Acceptance Scenarios**:

"An error" below means an answer in the format of [feature 006](../006-error-format/spec.md) (its FR-001). "A change" means one of these requests: holding seats, creating an event, publishing an event, changing the role of an account.

1. **AC-48.1** **Given** I have logged out on a device, **When** someone sends any of the changes with the access token of that session, which has not expired, and a role that may make the change, **Then** they receive the error of AC-09.3, with status 401 and code `UNAUTHORIZED`, whether the rest of the request is valid or not, and nothing stored changes.
2. **AC-48.2** **Given** my session ended in another way, because I logged out everywhere, because one of its refresh tokens was used a second time, or because its 7 days are over, **When** someone sends a change with an access token of it, **Then** the answer is the same as in AC-48.1.
3. **AC-48.3** **Given** a session of mine has ended, **When** I send a change from another session that is still open, also with an access token from before its last refresh, **Then** the change works as before.
4. **AC-48.4** **Given** my session has ended and its access token has not expired, **When** I ask for my own account or log out everywhere with it, **Then** I receive the same answers as before this story: my account (AC-09.1), and 204 (AC-20.3).
5. **AC-48.5** **Given** a developer adds an operation that needs a login and is no reading one, **When** it does not check the session, **Then** the test suite fails and names the operation, unless it is on the approved list of exceptions. That list has one entry: logging out everywhere.

### Edge Cases

- **The role does not allow the change**: 403 with code `FORBIDDEN`, whether the session is open or not, as before. Nothing changes either way.
- **The session ends at the same moment as the change**: the change counts as before the end or as after it. If the session was still open when it was checked, the change is made. TASK-019 has to look at this again for an account that is disabled, because it cancels the orders of that account.
- **The app gets this 401**: it does what it does for an expired access token. It refreshes, the refresh is refused (AC-12.4), and the user logs in again.
- **The session does not exist**, for example because its account was deleted: it counts as ended. Changing a role then gets 401; feature 010 said 403 for the token of a deleted admin, and this replaces it.
- **An access token from the last minutes of a session** can outlive the 7 days by up to 15 minutes (feature 012). From now on it only reads in that time.
- **A role was changed**: an access token keeps its old role for up to 15 minutes, as before (AC-10.3). This story looks at the session, not at the role.
- **The token is stolen and nobody has noticed**: the session is still open, so everything works. The user has to log out everywhere first.
- **The database cannot be reached, or answers too late**: status 500 with code `INTERNAL_ERROR`, and nothing changes. A change is never let through without the check.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: Before a change, the system MUST check that the session which the access token names is open: not ended, and its 7 days not over. Otherwise it MUST refuse the request and change nothing (AC-48.1, AC-48.2).
- **FR-002**: The answer MUST be the one for a token that is not valid, and MUST NOT tell that the session has ended (AC-48.1).
- **FR-003**: The end of one session MUST NOT affect another one, and a refresh MUST NOT affect the access tokens from before it (AC-48.3).
- **FR-004**: Reading operations and logging out everywhere MUST NOT need an open session (AC-48.4).
- **FR-005**: The test suite MUST find every operation that needs a login, is no reading one and does not check the session, except those on an approved list (AC-48.5).

### Key Entities

- **Session**: as in [feature 012](../012-stay-logged-in/spec.md). Nothing new is stored. So far only refreshing and logging out read it; now changes read it too.

## Success Criteria _(mandatory)_

- **SC-001**: In the test suite, 100% of the changes with an access token of an ended session are refused, for each of the four changes.
- **SC-002**: The next request after a logout is already refused; there is no waiting time.

## Out of Scope

- Refusing to read with the access token of an ended session. The owner accepted these 15 minutes. It should be looked at again before real payments, and for every operation that reads something secret, such as the code of a ticket.
- Disabling an account, and the check inside the transaction that holds the seats: TASK-019.
- Ending the old role of an access token at once (AC-10.3).
- Noticing that a token was stolen. The second use of a refresh token stays the only sign (AC-12.3).
- A security event for a refused access token. None of the refusals of an access token writes one today.
- Where the check happens once the services are split: the design of Phase 5.

## Assumptions

- **Every change is important.** One rule for all of them is easier to keep than a list of important ones. Cancelling an order (TASK-032), adding a section (TASK-029) and paying fall under it as soon as they exist.
- **Logging out everywhere is the exception**, because it must succeed when it is repeated (AC-20.3), and because it can only end sessions.
- **The same code as for every other refused access token**, because the app has to do the same thing.
