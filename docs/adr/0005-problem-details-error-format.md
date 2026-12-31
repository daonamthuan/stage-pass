# ADR 0005: Problem details as the API error format

- **Status**: Accepted
- **Date**: 2026-12-13
- **Feature**: [002-user-auth](../../specs/002-user-auth/plan.md), delivered by [006-error-format](../../specs/006-error-format/plan.md)
- **Updated**: 2026-12-23 by TASK-006: when `errors` is present, refusals without a field, the order of logger and body parser, and what a logged error keeps; 2026-12-27 by TASK-040: where the text of an error goes; 2026-12-27 by TASK-012: one file for the fixed texts; 2026-12-31 by TASK-046: `SERVICE_UNAVAILABLE`

## Context

Feature 001 defined no error body; failed requests return NestJS's default `{ statusCode, message, error }`, where `message` is sometimes a string and sometimes an array. Feature 002 is the first with client errors that callers must tell apart (duplicate email, last admin, invalid credentials), and later features need the same (for example `409 SEAT_UNAVAILABLE`). The contract check (ADR 0001) requires every error response to be documented with a schema.

## Decision

Every 4xx and 5xx response of the API is an **RFC 9457 problem details** object, content type `application/problem+json`, with these fields (contract schema `Problem`):

- `status`, `title`
- `code`: a stable upper-case code (`VALIDATION_FAILED`, `LAST_ADMIN`, …) that clients branch on
- `detail` (optional): a human-readable explanation, never containing secrets
- `correlationId`: the request's correlation ID (NFR-04)
- `errors`: one `{ field, message }` per invalid field. Always present with `VALIDATION_FAILED`, and never with another code

One global exception filter writes all errors. A 4xx that the framework raises without naming a field becomes `REQUEST_REJECTED`, unless its status has a code of its own (`NOT_FOUND`, `PAYLOAD_TOO_LARGE`). Unexpected errors become `500 INTERNAL_ERROR` with no detail and are logged with their stack. A request that got no database connection in time becomes `503 SERVICE_UNAVAILABLE` with `Retry-After` instead, and its cause is logged as a warning: nothing was changed, so the client can send it again. The readiness check is the one exception: its 503 keeps the `ReadinessResponse` body defined by feature 001.

The code throws an error under the name of its HTTP status:

- **403 and 404** take an optional message about this one case, such as the ID that was not found. It is sent as `detail`, because `title` is a fixed text for its `code`.
- **409** takes the same message, and brings its own `code` and `title`.
- **401** takes no message, so that it does not tell why access was refused. If it is not about the access token, it brings its own `code` and `title`.
- **400** takes its messages as entries in `errors`. They never repeat the rejected value.

The fixed texts, one for each `code`, are in `ERROR_MESSAGES` (`error-messages.ts`), so that the places that throw don't repeat or reword them. A message about one case is written where it is thrown.

A message names only what the caller sent or may see. It never holds a secret or personal data such as an email address, and it never tells that something exists which the caller may not know about. Where a spec says that two refusals look the same, it holds no value that differs between them: the 404 of a draft and of an unknown event names no ID (AC-23.6).

Request bodies are parsed after the logger has given the request its correlation ID, not by NestJS's own parser, which runs before it. A refused body is therefore answered and logged like any other request.

A logged error keeps only its type, message, stack and code. Errors of the database and its client can quote the data being written, in a property or in the message; where it is in the message, only the stack frames are kept.

## Consequences

- Clients branch on `code`, never on `title` or `detail`, so wording can change freely. Each feature lists its new codes in its contract and data model.
- Every operation's 4xx responses reference the shared `Problem` schema, so the contract check verifies error bodies too.
- Errors carry the correlation ID in the body as well as the header, so a user can quote it in a support request.
- After the Phase 3 split, every service returns the same format; the gateway passes problem bodies through unchanged.
