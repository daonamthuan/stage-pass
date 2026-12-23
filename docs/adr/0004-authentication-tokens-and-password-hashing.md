# ADR 0004: Authentication tokens and password hashing

- **Status**: Accepted
- **Date**: 2026-12-13
- **Feature**: [002-user-auth](../../specs/002-user-auth/plan.md)

## Context

The constitution requires JWT authentication and server-side role checks, and [SEC-DATA-001](../coding-standards.md#sec-data-001-hash-passwords-protect-sensitive-data) leaves the password-hashing algorithm to the auth feature's plan. The [spec](../../specs/002-user-auth/spec.md) (clarified) fixes a 15-minute access token, a single-use refresh token that rotates and can be revoked, reuse detection, logout, a 7-day session cap, and a login target of p95 under 1 s at 50 concurrent logins on one instance (SC-009). Passwords may be up to 128 characters.

## Decision

- **Passwords**: argon2id (`argon2` package) with OWASP's minimum parameters: 19 MiB memory, 2 iterations, parallelism 1. Hashes are stored as PHC strings, so the parameters can be raised later per hash. Passwords are normalized to Unicode NFC first, so the same text matches from every device; the form cannot change once real accounts exist. Unknown-email logins verify against a dummy hash so both failure cases cost the same.
- **Access tokens**: JWT signed with HS256 (`@nestjs/jwt`), 15 minutes, claims `sub`, `role`, `sid`, `iss`, `aud`. Verification pins the algorithm, issuer and audience. A global guard verifies the token without a database read; endpoints are protected unless marked `@Public()`. Changing a role also checks the caller's stored role (research R8).
- **Sessions and refresh tokens**: one `sessions` row per login (absolute 7-day expiry) and one `refresh_tokens` row per issued token, storing only its SHA-256 digest. Rotation is a conditional update (`used_at IS NULL`) in a transaction that first locks the session row; refresh and logout both take that lock, so concurrent ones run one after the other (research R3). Presenting a used token revokes the session.

Details and rejected alternatives: [research R1–R4](../../specs/002-user-auth/research.md).

## Consequences

- A revoked session or a role change takes effect within 15 minutes, not instantly, because access tokens are verified without state. The spec accepts this window (AC-02.15, AC-02.23). Instant revocation would need a per-request lookup, which can be added with Redis in Phase 2 if a need appears.
- HS256 means the verifier holds the signing secret. When services split in Phase 3, the gateway alone may verify; if services must verify too, switch to an asymmetric algorithm through a new ADR.
- argon2 is a native module. Its prebuilt binaries must work on every contributor OS and in CI; `@node-rs/argon2` is the fallback with the same algorithm and hash format.
- Reuse detection is strict: if a client refreshes, loses the response (for example to a network drop) and retries with the same token, the retry counts as reuse and the session is revoked, so the user must log in again. A grace window for retries would weaken detection of stolen tokens and needs its own state; the spec requires the strict rule (AC-02.21, AC-02.25). Clients should not retry a refresh blindly; on a failed refresh they log in again.
- Expired and revoked sessions accumulate until a purge job exists (BullMQ, Phase 2).
- Login has no rate limiting until Redis arrives in Phase 2 (SEC-API-001); this is a recorded deviation in the feature plan.
