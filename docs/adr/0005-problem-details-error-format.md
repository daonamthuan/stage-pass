# ADR 0005: Problem details as the API error format

- **Status**: Accepted
- **Date**: 2026-12-13
- **Feature**: [002-user-auth](../../specs/002-user-auth/plan.md), delivered by [006-error-format](../../specs/006-error-format/plan.md)
- **Updated**: 2026-12-23 by TASK-006: when `errors` is present, refusals without a field, the order of logger and body parser, and what a logged error keeps

## Context

Feature 001 defined no error body; failed requests return NestJS's default `{ statusCode, message, error }`, where `message` is sometimes a string and sometimes an array. Feature 002 is the first with client errors that callers must tell apart (duplicate email, last admin, invalid credentials), and later features need the same (for example `409 SEAT_UNAVAILABLE`). The contract check (ADR 0001) requires every error response to be documented with a schema.

## Decision

Every 4xx and 5xx response of the API is an **RFC 9457 problem details** object, content type `application/problem+json`, with these fields (contract schema `Problem`):

- `status`, `title`
- `code`: a stable upper-case code (`VALIDATION_FAILED`, `LAST_ADMIN`, …) that clients branch on
- `detail` (optional): a human-readable explanation, never containing secrets
- `correlationId`: the request's correlation ID (NFR-04)
- `errors`: one `{ field, message }` per invalid field. Always present with `VALIDATION_FAILED`, and never with another code

One global exception filter writes all errors. A 4xx that the framework raises without naming a field becomes `REQUEST_REJECTED`, unless its status has a code of its own (`NOT_FOUND`, `PAYLOAD_TOO_LARGE`). Unexpected errors become `500 INTERNAL_ERROR` with no detail and are logged with their stack. The readiness check is the one exception: its 503 keeps the `ReadinessResponse` body defined by feature 001.

Request bodies are parsed after the logger has given the request its correlation ID, not by NestJS's own parser, which runs before it. A refused body is therefore answered and logged like any other request.

A logged error keeps only its type, message, stack and code. Errors of the database and its client can quote the data being written, in a property or in the message; where it is in the message, only the stack frames are kept.

## Consequences

- Clients branch on `code`, never on `title` or `detail`, so wording can change freely. Each feature lists its new codes in its contract and data model.
- Every operation's 4xx responses reference the shared `Problem` schema, so the contract check verifies error bodies too.
- Errors carry the correlation ID in the body as well as the header, so a user can quote it in a support request.
- After the Phase 3 split, every service returns the same format; the gateway passes problem bodies through unchanged.
