# Feature Specification: US-12 Stay logged in

**Task**: TASK-012, on the branch `feature/012`

**Created**: 2026-12-26

**Status**: Draft

**Phase design**: none; Phase 0 has no design document. How sessions and refresh tokens work is decided in [ADR 0004](../../docs/adr/0004-authentication-tokens-and-password-hashing.md).

**Input**: "Stay logged in and log out", as [docs/tasks.md](../../docs/tasks.md) called this task before, written from the row of TASK-012 in [the old task file of feature 002](../002-user-auth/tasks.md). Logging out is split off as TASK-041: both together would be about 11 criteria and 900 lines, above the size guide.

## Context

An access token works for 15 minutes. After that, a user has to type the password again, which would break every purchase that takes longer. The login already hands out a refresh token for this (TASK-008), but nothing accepts it yet.

This story accepts it: the refresh token gets a new access token without the password, for up to 7 days after the login. Because it is worth 7 days, it is also what a thief wants most. So it works only once, and using it a second time ends the session for everyone who holds one of its tokens.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Stay logged in

As a logged-in user, I want new tokens without typing my password again, so that I can finish what I am doing, while a token that someone stole is soon worth nothing.

**Independent Test**: Log in and refresh: you get two new tokens, and the time the session ends has not moved. Send the first refresh token again: 401. Send the newest one: also 401, because the session has ended.

**Acceptance Scenarios**:

"An error" below means an answer in the format of [feature 006](../006-error-format/spec.md) (its FR-001). "Refreshing" means sending a refresh token to get new tokens; no access token is needed for it.

1. **AC-12.1** **Given** I am logged in, **When** I refresh, **Then** I receive status 200 with exactly the fields of a login: a new access token of the same session, its type `Bearer`, the time it expires (15 minutes from now), a new refresh token, and the time my session ends. The new access token names the role I have at that moment, also when an admin has changed it since I logged in. The new refresh token works for the next refresh.
2. **AC-12.2** **Given** I have refreshed as often as I like, **When** 7 days have passed since I logged in, **Then** I receive the error of AC-12.4 and have to log in again. No refresh moves the end of the session.
3. **AC-12.3** **Given** a refresh token that was used before, **When** anyone sends it again, **Then** they receive the error of AC-12.4 and the session ends: its newest refresh token is refused from then on. My sessions on other devices keep working. **Given** a refresh token that was not used yet, **When** 10 requests with it arrive at the same moment, **Then** exactly one receives new tokens, the other nine receive that error, and the session has ended.
4. **AC-12.4** **Given** a text that is no refresh token, a refresh token that StagePass never issued, one that was used before, or one whose session has ended or whose account does not exist any more, **When** someone refreshes with it, **Then** each of them receives the same error with status 401 and code `INVALID_REFRESH_TOKEN`, in which only the correlation ID differs, and no token. **When** the refresh token is missing, empty, longer than 128 characters or not a text, or the request has a field that the operation does not know, **Then** the error has status 400 and code `VALIDATION_FAILED`, names every invalid field and repeats nothing that was sent.
5. **AC-12.5** **Given** a refresh that fails because of a problem on the server, **When** I send the same refresh token again, **Then** I receive new tokens as in AC-12.1. The failed attempt has changed nothing.
6. **AC-12.6** **Given** successful and refused refreshes, **When** someone looks at the stored sessions, the log and the answers, **Then** the database holds only a digest of each refresh token and no access token, no log line holds a token, a password or an email address, only the answer to a successful refresh holds tokens, and that answer forbids caches to store it.
7. **AC-12.7** **Given** any log level, **When** a session ends because a refresh token was used twice, **Then** exactly one security event is written with its name, its outcome, the correlation ID of the request, the ID of the account and the ID of the session, also when many requests with that token arrive at the same moment. Every other refresh, successful or refused, writes no security event.

### Edge Cases

- **The answer gets lost on the way**, for example in a tunnel, and the app sends the same refresh token again: this counts as the second use, and the user has to log in again. The server cannot tell the user from a thief. The rule is strict on purpose (ADR 0004).
- **Two tabs of one browser refresh with the same token**: the same. An app has to send one refresh at a time and share its result.
- **The session has ended, but an access token of it is left**: it works until it expires, at most 15 minutes after it was issued, as ADR 0004 accepts. _Since [feature 048](../048-refuse-ended-session/spec.md) only for reading._
- **A refresh in the last minutes of the session** gives an access token for the full 15 minutes, so it can outlive the session by at most that long.
- **A refresh while the old access token still works** is allowed. The old one keeps working until it expires.
- **An expired or wrong access token sent along** does not matter. Clients refresh exactly when theirs has expired.
- **An admin changes the role at the moment of the refresh**: the new token has the old or the new role. With the old one, it keeps that role until it expires, like any token from before the change (AC-10.3).
- **A session from before this story**: its refresh token works like any other.
- **A used token whose session has ended already** is refused like any other. Nothing changes any more, so there is no second event.
- **The database cannot be reached, or answers too late**: status 500 with code `INTERNAL_ERROR`, no tokens and no security event. The refresh token still works (AC-12.5).
- **The connection to the database breaks at the very moment the new token is stored**: the user may get the same 500 although the old token is used up. The next try then counts as the second use, and the user has to log in again. The same happens if the API itself stops between storing the new token and sending the answer. AC-12.5 does not cover these two cases. If one of them hits the request that ends a session, the session has ended, but its security event is missing.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: The system MUST exchange a refresh token once for a new access token, valid for 15 minutes, and a new refresh token of the same session. The operation is public: the refresh token itself proves who asks. It MUST join the approved list of public operations of [feature 009](../009-see-own-account/spec.md) (AC-12.1).
- **FR-002**: The new access token MUST name the role that is stored at that moment (AC-12.1).
- **FR-003**: A session MUST end 7 days after its login at the latest, however often it is refreshed (AC-12.2).
- **FR-004**: The second use of a refresh token MUST end its session and no other session. There is no time in which a repeated request is forgiven (AC-12.3).
- **FR-005**: Of several requests with one refresh token at the same moment, at most one MUST succeed, also when several instances of the API run (AC-12.3).
- **FR-006**: All refused refresh tokens MUST get the same answer, which does not say what was wrong (AC-12.4).
- **FR-007**: A refresh MUST take effect as a whole or not at all: if it fails on the server, the refresh token that was sent keeps working (AC-12.5).
- **FR-008**: Refresh tokens MUST be stored only as a digest that cannot be turned back into the token. Tokens MUST NOT appear in a log line, nor in any answer but those to a successful login or refresh, which MUST forbid caches to store them (AC-12.6).
- **FR-009**: The system MUST write one structured security event for each session that ends because a refresh token was used twice, whatever log level is configured. These events are only log lines; there is no store to query them (AC-12.7).
- **FR-010**: This story adds one code to those of features 006 to 010 (AC-12.4):

  | Code                    | Status | Meaning                                                        |
  | ----------------------- | ------ | -------------------------------------------------------------- |
  | `INVALID_REFRESH_TOKEN` | 401    | The refresh token does not work, or not any more; log in again |

### Key Entities

- **Session**: as in [feature 008](../008-log-in/spec.md): one login of one user on one device. New: it can end before its 7 days are over, and it then has the time at which it ended. That is final.
- **Refresh token**: as in feature 008. New: it is used at most once and has the time of that use. A session has many of them over time, but only the newest one works.

## Success Criteria _(mandatory)_

- **SC-001**: With the README, a developer who has logged in gets new tokens with one command.
- **SC-002**: A user types the password once and stays logged in for 7 days, while no access token works for longer than 15 minutes.
- **SC-003**: In the test suite, 100% of the refresh tokens that are used twice are refused and their sessions end. Of 10 requests at the same moment with one token, exactly 1 succeeds, in every run.
- **SC-004**: The log of all refreshes in the test suite contains 0 of the tokens, passwords and email addresses that were used.

## Out of Scope

- **Logging out: TASK-041**, proposed with this spec. Until it is merged, a session ends only after 7 days or by the second use of a refresh token, and an app logs out by forgetting its tokens.
- Logging out on all devices at once: TASK-020. Refusing a disabled account: TASK-019. Both build on how a session ends here.
- Ending access tokens together with their session. ADR 0004 accepts the 15 minutes; Redis can close this window in Phase 2 if it is needed.
- Telling the user that their session ended because a token was used twice. The log has the event; email arrives in Phase 4.
- How the browser keeps the refresh token, and one refresh at a time over all tabs: the design of Phase 3, as the roadmap says.
- Limiting how often someone can try a refresh token: Phase 2, together with Redis. Nobody can guess one.
- Deleting sessions and refresh tokens that have ended: Phase 2, together with scheduled jobs.
- Searching the log over all actions for secrets: TASK-013.

## Assumptions

- The 15 minutes, the 7 days and the strict rule for a second use are the owner's decisions of 2026-12-12 for feature 002 ([ADR 0004](../../docs/adr/0004-authentication-tokens-and-password-hashing.md)) and do not change here.
- The refresh token is sent in the body of the request, as the login returns it in the body of its answer.
- A client that gets `UNAUTHORIZED` refreshes. A client that gets `INVALID_REFRESH_TOKEN` asks the user to log in. Because the codes differ, no client can end up refreshing in a circle.

## Where this comes from

The items are in `specs/002-user-auth/spec.md`, in the version of the branch `feature/002-impl`.

| Here     | Old item                                                                                                                                           |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-12.1  | AC-02.20, FR-017, and the refresh in AC-02.15 and FR-014                                                                                           |
| AC-12.2  | FR-019, the end after 7 days in AC-02.22, SC-007                                                                                                   |
| AC-12.3  | AC-02.21, AC-02.25, FR-018, SC-008. That other sessions keep working was written down only for logging out (AC-02.24)                              |
| AC-12.4  | AC-02.22, and the edge case "a token of an account that no longer exists" for refreshing. The 400 comes from the old contract and had no criterion |
| AC-12.5  | The edge case "a refresh that fails on the server keeps its token"                                                                                 |
| AC-12.6  | AC-02.26, FR-021, and FR-005 for refreshed tokens                                                                                                  |
| AC-12.7  | AC-02.27 and FR-024 for token reuse. That one event is written for each ended session, not for each request, was only in the old code              |
| TASK-041 | AC-02.23, AC-02.24, AC-02.27 for logging out, FR-020, and the edge case "refresh against logout"                                                   |

Nothing of the row of TASK-012 is left out.
