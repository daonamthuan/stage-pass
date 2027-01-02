# ADR 0004: Authentication tokens and password hashing

- **Status**: Accepted
- **Date**: 2026-12-13
- **Feature**: [002-user-auth](../../specs/002-user-auth/plan.md), delivered in parts; password hashing by [007-register-account](../../specs/007-register-account/plan.md), tokens and sessions from [008-log-in](../../specs/008-log-in/plan.md) on
- **Updated**: 2026-12-24 by TASK-007: the Unicode form of passwords, and the alternatives for hashing them. 2026-12-24 by TASK-008: the form of the refresh token, the first transaction, and the alternatives for tokens and sessions. 2026-12-26 by TASK-010: how roles are checked and changed. 2026-12-26 by TASK-012: requests with one refresh token at the same moment, and how a session ends. 2026-12-31 by TASK-020: the event for ending all sessions of an account. 2027-01-02 by TASK-048: changes need an open session

## Context

The constitution requires JWT authentication and server-side role checks, and [SEC-DATA-001](../coding-standards.md#sec-data-001-hash-passwords-protect-sensitive-data) leaves the password-hashing algorithm to the auth feature's plan. The [spec](../../specs/002-user-auth/spec.md) (clarified) fixes a 15-minute access token, a single-use refresh token that rotates and can be revoked, reuse detection, logout, a 7-day session cap, and a login target of p95 under 1 s at 50 concurrent logins on one instance (SC-009). Passwords may be up to 128 characters.

## Decision

- **Passwords**: argon2id (`argon2` package) with OWASP's minimum parameters: 19 MiB memory, 2 iterations, parallelism 1. Hashes are stored as PHC strings, so the parameters can be raised later per hash. Passwords are normalized to Unicode NFC first, because devices send the same accented text in different forms. This form cannot change once real accounts exist: every account whose password it affects would be locked out. Unknown-email logins verify against a dummy hash so both failure cases cost the same.
- **Access tokens**: JWT signed with HS256 (`@nestjs/jwt`), 15 minutes, claims `sub`, `role`, `sid`, `iss`, `aud`. Verification pins the algorithm, issuer and audience. A global guard verifies the token without a database read; endpoints are protected unless marked `@Public()`.
- **Sessions and refresh tokens**: one `sessions` row per login (absolute 7-day expiry) and one `refresh_tokens` row per issued token, storing only its SHA-256 digest. A refresh token is 32 random bytes, so a fast digest is enough: it cannot be guessed like a password. A login stores both rows in one transaction. Rotation is a conditional update (`used_at IS NULL`) in a transaction, which also settles concurrent refreshes. The transaction asks for `READ COMMITTED` itself: with `REPEATABLE READ`, a second use at the same moment would fail with an error and end nothing. Presenting a used token revokes the session.
- **Ending a session** before its 7 days are over means setting `revoked_at` where it is empty. It never becomes empty again, and every refresh reads it, so no refresh token of that session works afterwards. Of several requests that end one session, only the one that set the value writes the security event. An operation that ends all sessions of an account writes one event for all of them, with their number. Every operation that ends sessions does it this way, also logging out and disabling an account.
- **Changes need an open session**: an operation that needs a login and changes something also reads the session that `sid` names, in Postgres, and refuses the request if the session has ended. Such an operation says so with `@RequiresOpenSession()`, and a test finds one that does not. Logging out everywhere is the only exception, because repeating it must succeed. Reading operations do not check the session. So an access token that is left after a logout can read for up to 15 minutes, and change nothing.
- **Roles**: an operation names the roles that may use it with `@Roles()`. A second global guard compares them with the role in the token, also without a database read.
- **Changing a role** is the exception, because its effect outlives the token: the caller must also be an admin in the stored accounts at that moment. Otherwise a former admin could use the last 15 minutes of a token to become an admin again. Role changes run one after the other behind one lock in the database, so that at least one admin always remains. Every later operation that can take an admin away, such as disabling an account, does both.

Rejected for passwords:

- **bcrypt** ignores everything after 72 bytes, and passwords may have 128 characters.
- **scrypt** needs no package, but with OWASP's parameters it takes 128 MiB for each hash, too much for many logins at once.
- **Unicode NFKC** also merges characters that look different. NFC is the form that RFC 8265 prescribes for passwords.

Rejected for tokens and sessions:

- **Passport** is two more libraries and a layer of strategies for what one guard does in a few lines.
- **A database read for each request**, to end access tokens at once for reading too. Until TASK-048 there was none at all, to save the read on the way to every booking. But a booking writes to the same database anyway, and a seat that a thief holds after the logout stays held. Reading does less harm, so it keeps the 15 minutes. Checking the session on every request is a small step from here: look at it again before real payments.
- **A list of ended sessions in Redis** has to wait for Phase 2, and it is a second place that must agree with the first.
- **Server-side sessions without JWTs** are simpler, with one token and no refresh. But the session ID goes with every request and works for up to 7 days if it is stolen, where an access token alone works for 15 minutes, nothing notices its second use, and login, refresh and logout would have to be built again.
- **RS256** needs a pair of keys to manage while one service both signs and verifies.
- **A JWT as the refresh token** still needs a row in the database to be used once and revoked, so the signature adds nothing.
- **One token column on the session** cannot tell a token that was used before from one that never existed.
- **A session that every refresh extends** would let a stolen refresh token live forever.
- **A lock on the session** for everything that uses or ends it changes no result. A refresh that runs while the session ends gets a refresh token that is refused at its first use, as if it had come a moment earlier.

## Consequences

- A session that has ended can change nothing from the next request on, and read for at most 15 minutes. A role change takes effect within 15 minutes, because the role comes from the token (AC-10.3). Only changing roles is closed to a former admin at once.
- Every change costs one more read by primary key, and fails when the session cannot be read.
- HS256 means the verifier holds the signing secret. When services split in Phase 5, the gateway alone may verify; if services must verify too, switch to an asymmetric algorithm through a new ADR. Only the service that owns the sessions can read them then, so the design of Phase 5 decides who checks them.
- argon2 is a native module. Its prebuilt binaries must work on every contributor OS and in CI; `@node-rs/argon2` is the fallback with the same algorithm and hash format.
- Reuse detection is strict: if a client refreshes, loses the response (for example to a network drop) and retries with the same token, the retry counts as reuse and the session is revoked, so the user must log in again. A grace window for retries would weaken detection of stolen tokens and needs its own state; the spec requires the strict rule (AC-12.3). Clients should not retry a refresh blindly; on a failed refresh they log in again.
- Expired and revoked sessions accumulate until a purge job exists (BullMQ, Phase 2).
- Login has no rate limiting until Redis arrives in Phase 2 (SEC-API-001); this is a recorded deviation in the feature plan.
