# Feature Specification: US-20 Log out on all devices at once

**Task**: TASK-020, on the branch `feature/020`

**Created**: 2026-12-31

**Status**: Draft

**Phase design**: none; Phase 0 has no design document. How a session ends is decided in [ADR 0004](../../docs/adr/0004-authentication-tokens-and-password-hashing.md).

**Input**: "Log out on all devices at once" ([docs/tasks.md](../../docs/tasks.md)). The old feature 002 left this out, so there is no old document to write it from.

## Context

A user can log out on the device in front of them (TASK-041). That needs the refresh token of this device. Whoever lost a phone, or forgot to log out on a shared computer, does not have that token any more, and the session there goes on for up to 7 days.

This story lets a logged-in user end all of their sessions with one request, from any device. Disabling an account (TASK-019) will end the sessions of an account in the same way.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Log out on all devices at once

As a user who lost a device, I want to log out everywhere at once, so that nobody can go on with a session that I cannot reach any more.

**Independent Test**: Log in three times, as on three devices. Log out everywhere with the access token of one of them: 204. None of the three refresh tokens works any more. Log in again: the new session works.

**Acceptance Scenarios**:

"An error" below means an answer in the format of [feature 006](../006-error-format/spec.md) (its FR-001). "Logging out everywhere" means the request of this story.

1. **AC-20.1** **Given** I am logged in on three devices, **When** I log out everywhere with the access token of one of them, **Then** I receive status 204 without a body, and all three sessions have ended, also the one on this device: refreshing with any of their refresh tokens gets the error of AC-12.4, with status 401 and code `INVALID_REFRESH_TOKEN`. When I log in again, the new session works like any other.
2. **AC-20.2** **Given** other accounts are logged in too, **When** I log out everywhere, also if my request names another account in the address or in the body, **Then** their sessions go on.
3. **AC-20.3** **Given** I have no session to end, because all of them have ended or their 7 days are over, **When** I log out everywhere with an access token that still works, **Then** I receive the same 204, and nothing stored changes.
4. **AC-20.4** **Given** I have no valid access token, **When** I ask to log out everywhere, also with a refresh token in the body, **Then** I receive the error of AC-09.3, with status 401 and code `UNAUTHORIZED`, and no session ends.
5. **AC-20.5** **Given** I log out everywhere, **When** other requests of my account arrive at the same moment, **Then** 10 requests to log out everywhere all receive 204, and if a refresh succeeds at that moment, the refresh token it returns is refused at its first use.
6. **AC-20.6** **Given** any log level, **When** logging out everywhere ends at least one session, **Then** exactly one security event is written with its name, its outcome, the correlation ID of the request, the ID of the account, the ID of the session that asked for it, and how many sessions ended, also when many requests arrive at the same moment. A request that ends no session writes none. No log line holds a token.

### Edge Cases

- **The access tokens of all devices** work until they expire, at most 15 minutes after they were issued, as ADR 0004 accepts. So a thief can act for the user for that long, for example hold a seat (_superseded by [feature 048](../048-refuse-ended-session/spec.md): they can only read_). The app forgets its own token.
- **The access token has expired**: the app refreshes first, as for every other operation. If the session has ended too, the user logs in again.
- **An access token of a session that has ended already** still ends the other sessions until it expires. Whoever has it can make the user log in again, and gains nothing.
- **A login at the same moment**: it counts as before or after. If it counts as after, its session goes on.
- **A thief who knows the password** can log in again. Changing the password is not possible yet, and no phase has it. Until then, an admin can disable the account once TASK-019 is merged.
- **The account does not exist any more**: its sessions are gone with it, so this is AC-20.3.
- **The answer gets lost**: the app sends the request again and gets the same 204, as long as its access token works.
- **The database cannot be reached, or answers too late**: status 500 with code `INTERNAL_ERROR`, and no security event. Either all sessions end or none.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: Every logged-in user, whatever their role, MUST be able to end all open sessions of their own account with one request, including the one that asks (AC-20.1).
- **FR-002**: The account MUST come only from the verified access token. Nothing else in the request may choose another one (AC-20.2, AC-20.4).
- **FR-003**: All sessions MUST end together or not at all (AC-20.1).
- **FR-004**: The answer MUST NOT tell how many sessions there were (AC-20.1, AC-20.3).
- **FR-005**: Logging out everywhere twice, or at the same moment as anything else, MUST NOT fail (AC-20.3, AC-20.5).
- **FR-006**: A session MUST end in the same way as by logging out on one device: it is final, and no refresh token of it works afterwards (AC-20.1, AC-20.5).
- **FR-007**: The system MUST write one structured security event for each request that ends sessions, whatever log level is configured. Tokens MUST NOT appear in a log line (AC-20.6).

### Key Entities

- **Session**: as in [feature 012](../012-stay-logged-in/spec.md). It can now also end because its user logged out everywhere.

## Success Criteria _(mandatory)_

- **SC-001**: With the README, a developer who has logged in logs out everywhere with one command.
- **SC-002**: In the test suite, 100% of the refresh tokens that an account had before the request are refused after it, and 100% of those of other accounts still work.

## Out of Scope

- An admin who ends the sessions of someone else, and disabling an account: TASK-019.
- Ending access tokens together with their sessions. ADR 0004 accepts the 15 minutes; Redis can close this window in Phase 2 if it is needed.
- Logging out everywhere except on this device, and a list of your sessions: no phase has this.
- Changing the password, which would then also end all sessions: no phase has this.
- The button in the web app: Phase 3.
- Limiting how often someone can call it: Phase 2, together with Redis.

## Assumptions

- **The request needs the access token, not a refresh token.** It acts on the whole account, like every other operation of a logged-in user. Logging out on one device takes the refresh token because that token names the session, and because it must work without a valid access token.
- **This device is logged out too.** "Everywhere" then has no exception to explain, and the user is sure that no old session is left. Logging in again takes a moment.
- **One event for all sessions, not one for each.** One request is one thing that the user did. The stored sessions still show when each of them ended.
