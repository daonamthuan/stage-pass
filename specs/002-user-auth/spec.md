# Feature Specification: User Authentication and Roles

**Feature Branch**: `feature/002` (spec, plan and tasks), `feature/002-impl` (implementation)

**Created**: 2026-12-12

**Status**: Approved (merged in #15); implementation in progress

**Input**: User description: "Authentication and authorization (last Phase 0 feature, number 002). Users register with email and password (new accounts get the customer role), log in to receive a JWT access token, and call protected API endpoints with it. Role-based access control with three roles: customer, organizer, admin (specs/mission.md §2), enforced server-side. Admins can change a user's role (e.g. promote to organizer). Passwords hashed with a slow, salted algorithm (chosen in plan.md, SEC-DATA-001), never logged. Errors use the API error format. Phase 0 milestone: "a user can log in". Story US-02, ACs AC-02.1, AC-02.2, …"

## Context

Every later StagePass feature acts on behalf of someone: a customer holds seats, an organizer creates events, an admin operates the platform. Before any of them can be built, the API must know **who** is calling and **what they may do**. This feature delivers exactly that: account registration, login, authenticated access to the API, role-based authorization enforced on the server, and the admin ability to change roles. It is the last feature of [Phase 0](../roadmap.md#phase-0--foundation--v010) and builds on feature `001` (workspace, API app, database, error format, correlation IDs, quality gates).

All acceptance criteria belong to story **US-02** and are numbered `AC-02.N` across the sub-stories below.

## Clarifications

### Session 2026-12-12

- Q: What is the session model — token lifetime and whether a refresh mechanism is in scope? → A: Short-lived access tokens (15 minutes) plus a refresh token that the server stores and can revoke. Refresh tokens rotate on every use, and logout revokes the session (User Story 6).
- Q: How should an admin find the user whose role they want to change, given that the spec has no way to list or search accounts? → A: Nothing new in this feature; the admin obtains the user's ID out of band (from the user, e.g. via the current-user endpoint, or from the database).
- Q: Should security-relevant auth events be written to the logs as distinct, structured events? → A: Yes: login succeeded, login failed, refresh-token reuse detected, role changed and logout each produce one structured log event with the event type, outcome, account ID (when known) and correlation ID, and never a password, token or email address.
- Q: What speed target should login meet, given that slow password hashing is deliberately expensive and logins spike just before an on-sale? → A: Login p95 under 1 second with 50 concurrent logins on one API instance.
- Q: After a visitor registers, should they be logged in straight away, or log in with a separate request? → A: Separate request: registration only creates the account and returns no tokens; the user then logs in.

### Session 2026-12-22

- Q: Devices can send the same accented password as different Unicode sequences (`ậ` as one character or as a letter plus two marks). Should they count as the same password? → A: Yes: passwords are normalized to Unicode NFC before hashing. The length limits still count the characters as sent.

## User Scenarios & Testing _(mandatory)_

### User Story 1 — Register an account (Priority: P1)

As a visitor, I want to create an account with my email address and a password, so I can later log in and buy tickets.

**Why this priority**: Without accounts there is nobody to log in; registration is the entry point of every user journey.

**Independent Test**: Register a new email address and confirm the account exists with the customer role; try the same email again and invalid inputs and confirm each is rejected.

**Acceptance Scenarios**:

1. **AC-02.1** **Given** no account exists for `ana@example.com`, **When** I register with that email and a valid password, **Then** an account is created with the **customer** role, and the response contains the account's ID, email and role but never the password or its hash; no tokens are issued and no session is started (the user logs in separately, User Story 2).
2. **AC-02.2** **Given** an account exists for `ana@example.com`, **When** anyone registers with `ana@example.com` or a variant differing only in letter case or surrounding spaces (e.g. ` Ana@Example.com`), **Then** registration is rejected with a "conflict" error and no second account is created.
3. **AC-02.3** **Given** a registration request with a malformed email, a password shorter than 8 or longer than 128 characters, or a missing field, **When** I submit it, **Then** it is rejected with a "validation" error that names each invalid field, and no account is created.
4. **AC-02.4** **Given** a registration request that also includes a role (e.g. `admin`), **When** I submit it, **Then** it is rejected with a "validation" error naming the unexpected field, and no account is created.
5. **AC-02.5** **Given** two accounts registered with the same password, **When** their stored credentials are inspected, **Then** neither stores the password itself and the two stored hashes differ (salted), and the password appears in no log line or response.

---

### User Story 2 — Log in and call the API as myself (Priority: P1)

As a registered user, I want to log in with my email and password and receive an access token, so the API recognises me on later requests.

**Why this priority**: This is the Phase 0 milestone ("a user can log in") and the prerequisite for every protected endpoint.

**Independent Test**: Log in with correct credentials, call the "current user" endpoint with the returned token and see my own account; repeat with a wrong password, an unknown email, no token, a tampered token and an expired token and confirm each is refused.

**Acceptance Scenarios**:

1. **AC-02.6** **Given** an account for `ana@example.com` with password `correct-horse-1`, **When** I log in with those credentials (email in any letter case), **Then** I receive an access token valid for 15 minutes, the time it expires, and a refresh token.
2. **AC-02.7** **Given** a login attempt with a wrong password **or** with an email that has no account, **When** I submit it, **Then** both cases receive the **same** "unauthorized" error with the same message, so the response does not reveal whether the email is registered.
3. **AC-02.8** **Given** a valid access token, **When** I request my own account details, **Then** I receive my ID, email and role.
4. **AC-02.9** **Given** a protected endpoint, **When** I call it with no token, a malformed token, a token whose signature does not verify, or an expired token, **Then** I receive an "unauthorized" error and the endpoint does nothing.
5. **AC-02.10** **Given** the health checks from feature 001, **When** they are called without a token, **Then** they still succeed (public endpoints stay public).

---

### User Story 3 — Role-based access is enforced by the server (Priority: P1)

As the platform, I want every protected endpoint to declare which roles may use it and to refuse everyone else, so customers cannot perform organizer or admin actions even if they craft the request by hand.

**Why this priority**: The constitution requires server-side authorization; every later module (events, seats, booking) depends on this mechanism.

**Independent Test**: Call an admin-only endpoint as a customer, an organizer and an admin; only the admin succeeds.

**Acceptance Scenarios**:

1. **AC-02.11** **Given** an endpoint restricted to admins, **When** a customer or an organizer calls it with a valid token, **Then** they receive a "forbidden" error and the endpoint does nothing.
2. **AC-02.12** **Given** an endpoint restricted to admins, **When** an admin calls it with a valid token, **Then** the request is allowed.
3. **AC-02.13** **Given** any endpoint of the API, **When** it is not explicitly declared public, **Then** it requires a valid token (secure by default); an automated check lists every public endpoint and fails if one appears that is not on the approved list (registration, login, refresh, logout, health checks).
4. **AC-02.27** **Given** any of these actions: a successful login, a failed login, a refresh-token reuse, a role change, or a logout, **When** it happens, **Then** exactly one structured log event is written with the event type, the outcome, the account ID (when an account is known; for a role change also the admin's ID and the old and new role) and the correlation ID, and the event contains no password, token or email address.

---

### User Story 4 — Admin changes a user's role (Priority: P2)

As an admin, I want to change a user's role (for example promote a customer to organizer), so organizers can be onboarded without database access.

**Why this priority**: Organizers are needed from Phase 1 (event management), but the Phase 0 milestone only needs login.

**Independent Test**: As the initial admin, promote a customer to organizer, have that user log in again and confirm the new role; try to demote the last admin and confirm it is refused.

**Acceptance Scenarios**:

1. **AC-02.14** **Given** a customer account and an admin's token, **When** the admin sets that account's role to organizer, **Then** the change is saved and the response shows the updated account.
2. **AC-02.15** **Given** a user whose role was changed, **When** they next obtain an access token, by logging in or by refreshing, **Then** the new token carries the new role; an access token issued before the change keeps the old role until it expires (at most 15 minutes).
3. **AC-02.16** **Given** exactly one admin account, **When** a request would change that admin's role (including the admin changing their own), **Then** it is rejected with a "conflict" error and the role is unchanged.
4. **AC-02.17** **Given** a role-change request for an unknown user ID, or naming a role that does not exist, **When** an admin submits it, **Then** they receive a "not found" or a "validation" error respectively and nothing changes.
5. **AC-02.28** **Given** an admin whose admin role was taken away, **When** they use an access token issued before that to change any account's role, including their own, **Then** they receive a "forbidden" error and nothing changes. When two admins demote each other at the same moment, exactly one succeeds.

---

### User Story 5 — A first admin exists from deployment (Priority: P2)

As an operator, I want an initial admin account to be created from configuration when the system starts, so the platform can be administered without editing the database by hand.

**Why this priority**: Registration never grants admin, so without this nobody could ever perform User Story 4.

**Independent Test**: Start the API on an empty database with the initial-admin settings configured and log in as that admin; restart and confirm no duplicate is created and the existing password is not overwritten.

**Acceptance Scenarios**:

1. **AC-02.18** **Given** no account exists for the configured initial-admin email, **When** the API starts with an initial-admin email and password configured, **Then** an admin account with that email exists and can log in.
2. **AC-02.19** **Given** an account already exists for the configured initial-admin email, **When** the API starts again (with the same or a different configured password), **Then** no second account is created and the existing account's password and role are not changed.

---

### User Story 6 — Stay logged in safely, and log out (Priority: P2)

As a logged-in user, I want my short-lived access token to be renewed without typing my password again, and I want to be able to end my session, so a leaked access token is useful for minutes only and I control my own sessions.

**Why this priority**: The Phase 0 milestone (log in) is met without it, but without refresh every user would have to re-enter their password every 15 minutes, which would break checkout from Phase 1 on.

**Independent Test**: Log in, refresh and confirm a new access token and a new refresh token; reuse the old refresh token and confirm it is refused and the session is revoked; log out and confirm the refresh token no longer works.

**Acceptance Scenarios**:

1. **AC-02.20** **Given** a valid refresh token, **When** I use it to refresh, **Then** I receive a new 15-minute access token carrying my **current** stored role, and a new refresh token; the refresh token I used is no longer valid (rotation).
2. **AC-02.21** **Given** a refresh token that has already been used once, **When** anyone presents it again, **Then** they receive an "unauthorized" error **and** the whole session it belongs to is revoked, so the newest refresh token of that session stops working too (reuse detection).
3. **AC-02.22** **Given** a refresh token that is malformed (any value the request format accepts that is not a token the server issued), unknown, revoked, or belongs to a session started more than 7 days ago, **When** it is used to refresh, **Then** an "unauthorized" error is returned and no token is issued.
4. **AC-02.23** **Given** I am logged in, **When** I log out with my refresh token, **Then** that session is revoked and its refresh token can no longer be used; the same holds when the token presented has already been used for a refresh, because it still identifies its session; logging out again with the same token also succeeds (idempotent) and reveals nothing. Access tokens already issued remain valid until they expire (at most 15 minutes).
5. **AC-02.24** **Given** I am logged in on two devices (two sessions), **When** I log out on one, **Then** the other session keeps working.
6. **AC-02.25** **Given** two refresh requests with the same valid refresh token arrive at the same moment, **When** they are handled, **Then** exactly one succeeds and the other is treated as reuse (AC-02.21).
7. **AC-02.26** **Given** stored sessions, **When** the session store is inspected, **Then** no refresh token can be read back from it in usable form (only a one-way digest is stored).

---

### Edge Cases

- Email addresses are compared case-insensitively with surrounding whitespace removed, at registration and at login.
- The same accented password sent by two devices in different Unicode forms (composed or decomposed) is one password: an account registered on one device can log in on the other.
- Two registrations for the same email at the same moment: exactly one succeeds and the other receives "conflict" (uniqueness is guaranteed by the data store, not by a prior lookup alone).
- A valid access token for an account that no longer exists is refused with "unauthorized" by every endpoint that acts on the caller's account (such as the current-user endpoint); other endpoints accept it until it expires, at most 15 minutes, the same window as for role changes and logout. The one exception is changing a role, which needs a stored admin account (AC-02.28). Its session can no longer be refreshed. (Account deletion itself is out of scope; this covers test clean-up and future features.)
- A request with a valid token and role data in its body: the body's role is never trusted; only the verified token and the stored account decide.
- A refresh and a logout for the same session at the same moment: they take effect one after the other, never interleaved; if the refresh completes first, the logout still revokes the session, so its new refresh token is refused.
- A refresh that fails because of an error on the server does not use up the refresh token: the client can try again with it.
- The database cannot be used while the API starts with an initial admin configured: the API still starts, as in feature 001 (AC-01.23), and logs an error. The admin is created at the next start.
- The configured initial-admin email belongs to an account that is not an admin: the account is not changed (AC-02.19), and the API logs a warning, because the platform may have no admin.
- Several API instances starting at the same moment with the same initial admin: exactly one account is created.
- Oversized inputs (e.g. a 10,000-character password or email) are rejected as validation errors without being hashed.
- Every error response uses the API's standard error format and carries the request's correlation ID (see Assumptions).

## Requirements _(mandatory)_

### Functional Requirements

#### Accounts and registration

- **FR-001**: The system MUST let a visitor register with an email address and a password; every self-registered account gets the **customer** role, registration MUST NOT issue tokens or start a session, and registration MUST reject any extra field such as a role (AC-02.1, AC-02.4).
- **FR-002**: Email addresses MUST be unique, compared case-insensitively after trimming whitespace, and uniqueness MUST hold under concurrent registrations (AC-02.2).
- **FR-003**: Passwords MUST be 8 to 128 characters long; no other composition rules are imposed in this feature (AC-02.3).
- **FR-004**: Passwords MUST be stored only as a slow, salted one-way hash; the algorithm and its cost settings are chosen and justified in `plan.md` (SEC-DATA-001, AC-02.5). Passwords MUST be normalized to Unicode NFC before hashing, so equal text always matches (AC-02.6).
- **FR-005**: Passwords, password hashes and tokens MUST NOT appear in any log line, and MUST NOT appear in any response except the tokens returned by login and refresh. This includes the errors that the database and its client raise. Responses that carry tokens MUST forbid caches to store them.

#### Login and tokens

- **FR-006**: On successful login the system MUST start a **session** and issue a signed access token valid for **15 minutes** that identifies the account and its role, together with a refresh token for that session (AC-02.6).
- **FR-007**: Failed logins MUST return one identical "unauthorized" response whether the email is unknown or the password is wrong (AC-02.7).
- **FR-008**: The system MUST provide an endpoint that returns the calling user's own account: ID, email and role (AC-02.8).
- **FR-009**: The token signing secret MUST come from configuration validated at start-up (feature 001, FR-007) and MUST NOT be committed.

#### Authorization

- **FR-010**: Every endpoint MUST require a valid access token unless it is explicitly declared public. Registration, login, refresh, logout and the health checks are the only public endpoints in this feature; refresh and logout are authenticated by the refresh token itself (AC-02.9, AC-02.10, AC-02.13).
- **FR-011**: An endpoint MUST be able to restrict access to one or more roles; a caller with a valid token but a disallowed role receives "forbidden" (AC-02.11, AC-02.12).
- **FR-012**: Authorization decisions MUST be made on the server from the verified token, never from client-supplied role data.

#### Role management

- **FR-013**: Admins MUST be able to set any account's role to customer, organizer or admin (AC-02.14, AC-02.17). The account is addressed by its ID; this feature provides no way to list or search accounts. The caller MUST be an admin in the stored accounts at that moment, not only in their access token, so a demoted admin cannot use the token's last 15 minutes to become an admin again (AC-02.28).
- **FR-014**: A role change MUST take effect the next time the user obtains an access token (login or refresh); access tokens already issued keep their role until they expire, at most 15 minutes (AC-02.15), except for changing roles (FR-013).
- **FR-015**: The system MUST refuse any role change that would leave zero admin accounts (AC-02.16).
- **FR-016**: On start-up the API MUST create the initial admin from configuration if, and only if, no account with that email exists; it MUST never modify an existing account (AC-02.18, AC-02.19).

#### Sessions, refresh and logout

- **FR-017**: A refresh token MUST be exchangeable once for a new access token (with the account's current stored role) and a new refresh token of the same session; the used token MUST become invalid immediately (rotation), also under concurrent requests (AC-02.20, AC-02.25).
- **FR-018**: Presenting an already-used refresh token MUST revoke the whole session it belongs to (AC-02.21).
- **FR-019**: A session MUST end at the latest 7 days after the login that started it, however often it is refreshed; after that the user must log in again (AC-02.22).
- **FR-020**: Users MUST be able to log out by presenting their refresh token; logout revokes only that session and is idempotent (AC-02.23, AC-02.24).
- **FR-021**: The server MUST store sessions so they can be revoked, but MUST store refresh tokens only as a one-way digest (AC-02.26). Refresh tokens fall under FR-005 like passwords and access tokens.

#### Contracts, errors and tests

- **FR-022**: The registration, login, refresh, logout, current-user and role-change endpoints, the token security scheme, and their error responses (validation, unauthorized, forbidden, not found, conflict) MUST be defined in the shared API contract before they are implemented (Principle II).
- **FR-023**: Every acceptance criterion MUST have an automated test whose name contains its AC code, running against a real database (Principle III).
- **FR-024**: The system MUST write one structured security log event for each successful login, failed login, refresh-token reuse, role change and logout, as described in AC-02.27 (Principle VIII), whatever log level is configured. These events are logs only; no queryable audit store is added in this feature.

### Key Entities

- **User account**: A person who can log in. Has a unique ID, a normalized unique email, a password hash, exactly one role, and creation and last-update timestamps.
- **Role**: One of `customer`, `organizer`, `admin` (mission §2). A fixed set in this feature; not user-definable.
- **Session**: One login of one user on one client. Has a start time, an end time (7 days after start at most), a revoked flag, and the digest of its current refresh token plus the digests of the tokens it has already used (for reuse detection). Belongs to one user account; a user can have several.
- **Access token**: A signed credential valid for 15 minutes, issued at login or refresh, that identifies the account and the role it had at the time of issue. Not stored by the server.
- **Refresh token**: An opaque, single-use credential tied to one session, exchanged for a new access token and a new refresh token. Only its digest is stored.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: A new visitor can register and then log in with two requests, in under 1 minute end to end using a command-line HTTP client and the README.
- **SC-002**: 0 non-public endpoints are reachable without a valid token; 100% of the missing, tampered and expired token cases in the test suite are refused.
- **SC-003**: 100% of role-restricted test calls made by a disallowed role are refused with "forbidden".
- **SC-004**: A scan of all log output produced by the auth test suite finds 0 occurrences of any test password or issued token.
- **SC-005**: Of 20 simultaneous registrations for the same email, exactly 1 succeeds and 19 receive "conflict".
- **SC-006**: Login responses for an unknown email and for a wrong password are identical in status and in every body field except `correlationId`, which differs per request by design.
- **SC-007**: A logged-in user stays logged in for up to 7 days without re-entering their password, while any single access token is usable for at most 15 minutes.
- **SC-008**: 100% of reused refresh tokens in the test suite are refused and their sessions revoked; of 10 simultaneous refreshes with one token, exactly 1 succeeds.
- **SC-009**: With 50 users logging in at the same time against a single API instance, 95% of logins complete in under 1 second. The password-hashing cost chosen in `plan.md` must meet this target, and the measurement is recorded with the feature.

## Assumptions

- **Out of scope**: email verification, password reset and change, "log out everywhere" and admin revocation of other users' sessions, revoking access tokens before they expire, account deletion, listing or searching accounts (admins obtain a user's ID out of band), social or single sign-on login, multi-factor authentication, and any login UI. Email delivery arrives only in Phase 3, so password reset can be specified then.
- **Brute-force protection** (rate limiting on login) is deferred to Phase 2, where the roadmap introduces rate limiting. This feature only ensures failed logins reveal nothing.
- JWT and server-side role enforcement are mandated by the constitution (Security and Configuration); clients send the token in the standard `Authorization: Bearer` header. No cookies are used in Phase 0, because the web app has no login UI yet.
- The initial admin's email and password come from the API's environment configuration (placeholders in its example environment file). If they are not configured, no admin is created and the API still starts.
- The refresh token is sent in the request body, not in a cookie, for the same reason. The 7-day session limit is absolute (not extended by refreshing), so a stolen refresh token cannot keep a session alive forever.
- Feature 001 defined no error body, so this feature introduces the API's standard error format, used by every endpoint: each error carries a stable machine-readable code and the request's correlation ID (format chosen in `plan.md`). Correlation ID handling from feature 001 is reused unchanged.
- Feature 001 (monorepo foundation) was merged before the implementation of this feature started.
