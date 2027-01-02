# Feature Specification: US-41 Log out

**Task**: TASK-041, on the branch `feature/041`

**Created**: 2026-12-30

**Status**: Draft

**Phase design**: none; Phase 0 has no design document. How a session ends is decided in [ADR 0004](../../docs/adr/0004-authentication-tokens-and-password-hashing.md).

**Input**: "Log out", split off from TASK-012 and written from the row of TASK-041 in [the old task file of feature 002](../002-user-auth/tasks.md).

## Context

A user stays logged in for up to 7 days (TASK-012). So far, an app can only forget its tokens. Whoever has a copy of the refresh token, for example on a shared computer, can go on with it until the 7 days are over.

This story lets the user end the session itself. After that, no copy of its refresh tokens gets new tokens.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Log out

As a logged-in user, I want to log out on the device I am using, so that nobody can go on with my session after me.

**Independent Test**: Log in twice, as on two devices. Log out with the refresh token of the first login: 204. Refreshing with this token gets 401, and refreshing with the one of the second login still works.

**Acceptance Scenarios**:

"An error" below means an answer in the format of [feature 006](../006-error-format/spec.md) (its FR-001). "Logging out" means sending a refresh token to end its session; no access token is needed for it.

1. **AC-41.1** **Given** I am logged in, **When** I log out with my refresh token, **Then** I receive status 204 without a body, and from then on refreshing with this token gets the error of AC-12.4, with status 401 and code `INVALID_REFRESH_TOKEN`. An access token that I send along does not matter, not even an expired or a wrong one.
2. **AC-41.2** **Given** I have refreshed since I logged in, **When** I log out with an older refresh token of the session, one that was used before, **Then** the session ends as in AC-41.1, also for its newest refresh token.
3. **AC-41.3** **Given** I am logged in on two devices, **When** I log out on one, **Then** the other one keeps working, and so do the sessions of all other accounts.
4. **AC-41.4** **Given** a refresh token whose session has ended already, by logging out, by a second use or because its 7 days are over, a refresh token that StagePass never issued, or a text that is no refresh token, **When** someone logs out with it, **Then** they receive the same 204 as in AC-41.1, in which only the correlation ID differs, and nothing stored changes. **When** the refresh token is missing, empty, longer than 128 characters or not a text, or the request has a field that the operation does not know, **Then** they receive an error with status 400 and code `VALIDATION_FAILED` that names every invalid field and repeats nothing that was sent.
5. **AC-41.5** **Given** I log out, **When** other requests of the same session arrive at the same moment, **Then** the session has ended afterwards: 10 requests to log out all receive 204, and if a refresh succeeds at that moment, the refresh token it returns is refused at its first use.
6. **AC-41.6** **Given** any log level, **When** logging out ends a session, **Then** exactly one security event is written with its name, its outcome, the correlation ID of the request, the ID of the account and the ID of the session, also when many requests arrive at the same moment. Logging out that ends no session writes none. No log line holds a token.

### Edge Cases

- **The access token of the session** works until it expires, at most 15 minutes after it was issued, as ADR 0004 accepts. _Since [feature 048](../048-refuse-ended-session/spec.md) only for reading._ The app forgets it when it logs out.
- **The answer gets lost**: the app sends the request again and gets the same 204.
- **Someone who stole a refresh token logs out with it**: the user has to log in again. The thief could do the same by using the token a second time (AC-12.3), and gains nothing.
- **A used refresh token is sent to log out**: this is not the second use of AC-12.3. The session ends either way, but the event says that somebody logged out.
- **The account does not exist any more**: its sessions are gone with it, so this is the case of a token that was never issued.
- **The database cannot be reached, or answers too late**: status 500 with code `INTERNAL_ERROR`, and no security event. The session goes on, and the app can try again.
- **The connection to the database breaks at the very moment the end is stored**: the user may get a 500 although the session has ended. Trying again gets the 204, but the security event is missing.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: The system MUST end the session of the refresh token that it receives, whether this token was used before or not (AC-41.1, AC-41.2).
- **FR-002**: The operation is public: the refresh token itself proves who asks. It MUST join the approved list of public operations of [feature 009](../009-see-own-account/spec.md) (AC-41.1).
- **FR-003**: Logging out MUST NOT end any other session (AC-41.3).
- **FR-004**: The answer MUST NOT tell whether there was a session to end (AC-41.4).
- **FR-005**: Logging out twice, or at the same moment as anything else, MUST NOT fail and MUST NOT leave the session open (AC-41.4, AC-41.5).
- **FR-006**: The system MUST write one structured security event for each session that ends by logging out, whatever log level is configured (AC-41.6).
- **FR-007**: Tokens MUST NOT appear in a log line or in the answer (AC-41.4, AC-41.6).

### Key Entities

- **Session**: as in [feature 012](../012-stay-logged-in/spec.md). It can now also end because its user logged out. As before, the end is final.

## Success Criteria _(mandatory)_

- **SC-001**: With the README, a developer who has logged in logs out with one command.
- **SC-002**: In the test suite, 100% of the refresh tokens of a session are refused after its user logged out, also those issued at the same moment.

## Out of Scope

- Logging out on all devices at once: TASK-020.
- Ending access tokens together with their session. ADR 0004 accepts the 15 minutes; Redis can close this window in Phase 2 if it is needed.
- A list of your sessions, to end one from another device: no phase has this.
- The button in the web app, and what a browser does with its tokens: Phase 3.
- Limiting how often someone can call it: Phase 2, together with Redis.

## Assumptions

- **The request has the refresh token in its body**, like the refresh. The access token names the session as well, but it has often expired when someone logs out, and logging out must not fail for that.
- **A session that is over after 7 days is not ended again.** Nothing goes on with it, so there is nothing to record.

## Where this comes from

The items are in `specs/002-user-auth/spec.md`, in the version of the branch `feature/002-impl`.

| Here    | Old item                                                                                                                    |
| ------- | --------------------------------------------------------------------------------------------------------------------------- |
| AC-41.1 | AC-02.23, FR-020                                                                                                            |
| AC-41.2 | "The same holds when the token presented has already been used" in AC-02.23                                                 |
| AC-41.3 | AC-02.24                                                                                                                    |
| AC-41.4 | "Logging out again also succeeds and reveals nothing" in AC-02.23. The 400 comes from the old contract and had no criterion |
| AC-41.5 | The edge case "a refresh and a logout at the same moment"                                                                   |
| AC-41.6 | AC-02.27 and FR-024 for logging out                                                                                         |

**Left out on purpose**: the old code also wrote an event for logging out without a session, with the outcome `no_session`. ADR 0004 now says that only the request that ends a session writes the event. The request line in the log still shows every call.
