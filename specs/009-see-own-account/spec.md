# Feature Specification: US-09 See your own account, and refuse calls without a token

**Task**: TASK-009, on the branch `feature/009`

**Created**: 2026-12-25

**Status**: Draft

**Phase design**: none; Phase 0 has no design document. How tokens are checked is decided in [ADR 0004](../../docs/adr/0004-authentication-tokens-and-password-hashing.md). [The design of Phase 1](../../docs/design/phase-1.md) builds on this story: its operations are closed unless they are declared public.

**Input**: "See your own account, and refuse calls without a token" ([docs/tasks.md](../../docs/tasks.md)), written from the row of TASK-009 in [the old task file of feature 002](../002-user-auth/tasks.md).

## Context

A user can log in and gets an access token (TASK-008), but nothing accepts it yet. This story gives the token its first use: it shows users their own account. Both halves of the title are one result, because an account can only be "your own" once the API knows who is calling.

From here on, every operation is closed to callers without a valid token unless someone opened it on purpose. Everything that acts in a user's name builds on this: changing a role (TASK-010), creating an event (TASK-025) and holding a seat (TASK-026).

## User Scenarios & Testing _(mandatory)_

### User Story 1 - See your own account

As a logged-in user, I want to see my own account and be the only one who can, so that I know StagePass acts in my name and in nobody else's.

**Independent Test**: Log in and ask for your own account with the access token: the answer has your ID, email and role. Ask again without the token, and with one changed character in it: both get the same 401.

**Acceptance Scenarios**:

"An error" below means an answer in the format of [feature 006](../006-error-format/spec.md) (its FR-001).

1. **AC-09.1** **Given** I am logged in, **When** I ask for my own account with my access token, **Then** I receive status 200 with exactly my ID, email and role, as they are stored at that moment. This also holds when my role has changed since I logged in and the token still names the old one.
2. **AC-09.2** **Given** Ana and Binh each have an account, **When** Ana asks for her own account and her request also names Binh's ID or another role, in the address, in a header or in the body, **Then** she receives her own account with its stored role.
3. **AC-09.3** **Given** an operation that is not public, **When** someone calls it without a token, with a text that is no token, with a token that was changed, that was signed with another secret or algorithm, or that was made for another service, or with a token that has expired (15 minutes after it was issued), **Then** each of them receives the same error with status 401 and code `UNAUTHORIZED`, in which only the correlation ID differs, with the header `WWW-Authenticate: Bearer`, and the operation does not run.
4. **AC-09.4** **Given** a valid token whose account does not exist any more, **When** someone asks for their own account with it, **Then** they receive the error of AC-09.3.
5. **AC-09.5** **Given** the health checks, the registration and the login, **When** someone calls them without a token or with one that AC-09.3 refuses, **Then** they answer as they did before this story.
6. **AC-09.6** **Given** a developer adds an operation and does not declare it public, **When** someone calls it without a valid token, **Then** they receive the error of AC-09.3. An automated check calls every operation of the API without a token and fails if one that is not on the approved list lets the call through. The list holds the four operations of AC-09.5, and those that another merged spec declares public.
7. **AC-09.7** **Given** requests with accepted and with refused tokens, **When** someone looks at the log and at the answers, **Then** none of them holds a token, except the answer to a successful login.

### Edge Cases

- **The role in the token is out of date.** The answer shows the stored role (AC-09.1). The token keeps its old role until it expires, at most 15 minutes later.
- **The account does not exist any more, and the token is used for another operation**: the token is accepted until it expires, because it is checked without the database (ADR 0004). Nothing in StagePass deletes accounts yet.
- **The word `Bearer` in another case**, such as `bearer`, is accepted, as RFC 9110 says.
- **A token anywhere but in the `Authorization` header**, for example in the address or in a cookie, is not looked at. The call counts as one without a token.
- **A token that expires while its request runs**: it is checked once, at the start, and the request finishes.
- **An unknown address, or a body that cannot be read** (broken JSON, too large): these are refused before the token is looked at, with the errors of feature 006.
- **The database cannot be reached**: a call without a valid token still gets 401. Asking for your own account with a valid token gets status 500 with code `INTERNAL_ERROR`, not 401, so that a client does not throw away a token that is still good.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: The system MUST let users see their own account: ID, email and role, as stored (AC-09.1).
- **FR-002**: Every operation MUST need a valid access token unless it is declared public. The public ones are the two health checks, the registration and the login. A later story that needs a public operation declares it in its own spec and adds it to the approved list (AC-09.3, AC-09.5, AC-09.6).
- **FR-003**: A token is valid if StagePass signed it with its secret and its algorithm, for itself, if it has not expired, and if it names an account, a known role and a session. Everything else MUST be refused (AC-09.3).
- **FR-004**: Who is calling, and with which role, MUST come only from the verified token and the stored account, never from anything else in the request (AC-09.2).
- **FR-005**: Every refusal MUST look the same and MUST NOT say what was wrong with the token (AC-09.3, AC-09.4).
- **FR-006**: Access tokens MUST NOT appear in a log line, and in no answer but the one to a successful login (AC-09.7).
- **FR-007**: This story adds one code to those of features 006 to 008 (AC-09.3):

  | Code           | Status | Meaning                                                              |
  | -------------- | ------ | -------------------------------------------------------------------- |
  | `UNAUTHORIZED` | 401    | The operation needs a valid access token; refresh it or log in again |

### Key Entities

- **Access token**: as in [feature 008](../008-log-in/spec.md). This story checks it and adds nothing to it.
- **Caller**: who a verified token says is calling: an account, its role at the time of the login, and a session. It exists only while a request runs.

## Success Criteria _(mandatory)_

- **SC-001**: With the README, a developer logs in and sees their own account with two commands in under a minute.
- **SC-002**: 0 operations outside the approved list let a call without a valid token through.
- **SC-003**: The answers to all calls that AC-09.3 lists are equal in status and in every field but the correlation ID.

## Out of Scope

- Which role may do what, and the error 403: TASK-010.
- Getting a new access token without a password, and logging out: TASK-012.
- Refusing the token of a disabled account: TASK-019.
- Ending an access token before its 15 minutes are over. ADR 0004 accepts this window; Redis can close it in Phase 2 if it is needed.
- A security event for each refused token. An expired token is normal: every client meets one after 15 minutes. The request line shows the 401 with its correlation ID.
- A token that a caller puts in the address: the request line logs the address as it was sent. TASK-013 decides about it, as in features 006 to 008.
- Changing your own email address or password. This has no task yet.
- A page that shows the account: Phase 3.

## Assumptions

- **A client treats every `UNAUTHORIZED` alike**: it gets a new token or asks the user to log in. It knows from the login when its token expires, so the answer does not have to say that this was the reason.
- **Registration and login stay public even when a token is sent with them.** Otherwise a client that sends an expired token with every request could not log in again.

## Where this comes from

The items are in `specs/002-user-auth/spec.md`, in the version of the branch `feature/002-impl`.

| Here    | Old item                                                                                                  |
| ------- | --------------------------------------------------------------------------------------------------------- |
| AC-09.1 | AC-02.8, FR-008. That the stored role wins over the one in the token was not written down before          |
| AC-09.2 | FR-012, and the edge case "role data in a body is never trusted"                                          |
| AC-09.3 | AC-02.9, FR-010, the second half of SC-002. The header comes from the old research (R2)                   |
| AC-09.4 | The edge case "a token of an account that no longer exists"                                               |
| AC-09.5 | AC-02.10, and FR-010 for registration and login. Refreshing and logging out join the list with TASK-012   |
| AC-09.6 | AC-02.13, the first half of SC-002                                                                        |
| AC-09.7 | FR-005 for access tokens that are sent, which had no criterion. TASK-013 checks it again over all actions |

Nothing of the row of TASK-009 is left out.
