# Feature Specification: US-06 Answer every error in one format

**Task**: TASK-006, on the branch `feature/006`

**Created**: 2026-12-23

**Status**: Draft

**Phase design**: none; Phase 0 has no design document. The format itself is decided in [ADR 0005](../../docs/adr/0005-problem-details-error-format.md).

**Input**: "Answer every error in one format" ([docs/tasks.md](../../docs/tasks.md)), written from the row of TASK-006 in [the old task file of feature 002](../002-user-auth/tasks.md).

## Context

Today a failed request gets the framework's own body, where `message` is sometimes a text and sometimes a list, and nothing in it is stable enough for a program to act on. The next stories (register, log in, change a role) all have errors that a client must tell apart. This story gives them one format to use, and adds no endpoint.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - One format for every error

As a developer of a client of the StagePass API, I want every error to have the same format, with a stable code and the request's correlation ID, so that my program can react to any error with one piece of code, and support can find the request when I quote the ID.

**Independent Test**: Send requests that fail in different ways (unknown address, broken body, body that is too large, invalid fields, a failure inside the API). Every answer has the same format, and its correlation ID leads to the log lines of that request.

**Acceptance Scenarios**:

"An error" below means an answer in the format of FR-001.

1. **AC-06.1** **Given** the running API, **When** a client calls an address that does not exist, or an existing address with a method it does not support, **Then** it receives an error with status 404 and code `NOT_FOUND`.
2. **AC-06.2** **Given** any address, **When** a client sends a body that is declared as JSON but is not valid JSON, **Then** it receives an error with status 400 and code `VALIDATION_FAILED`, with one entry in `errors` whose `field` is empty because it concerns the whole body, and the answer repeats nothing of the body.
3. **AC-06.3** **Given** any address, **When** a client sends a JSON body larger than 100 KB, **Then** it receives an error with status 413 and code `PAYLOAD_TOO_LARGE`. **When** the body cannot be read for a reason that concerns no field, **Then** the code is `REQUEST_REJECTED`, with status 415 for a character set or compression the API does not support, and 400 for a compressed body that cannot be unpacked.
4. **AC-06.4** **Given** an operation that defines which fields its body has, **When** a client sends a body with several invalid fields, including one the operation does not know and one inside another field, **Then** it receives an error with status 400 and code `VALIDATION_FAILED` that names every invalid field exactly once, by its path (for example `address.city`), and no valid one. The answer repeats none of the rejected values, and the operation does nothing.
5. **AC-06.5** **Given** an operation that fails for a reason nobody foresaw, **When** a client calls it, **Then** it receives an error with status 500 and code `INTERNAL_ERROR` that says nothing about the cause, and the cause is logged once, with its stack and the correlation ID of the request.
6. **AC-06.6** **Given** a database error that quotes the data being written (a constraint refuses the row, or a value cannot be converted), **When** it makes a request fail, **Then** neither the answer nor any log line contains a value of that data, and the log still says which kind of error it was and where in the code it happened.
7. **AC-06.7** **Given** a request that is refused before it reaches an operation (AC-06.1 to AC-06.3), **When** it carries an `X-Correlation-Id`, **Then** the header and the body of the answer both carry that value unchanged, and exactly one request line with it is logged. Without one, the API generates an ID and does the same.

### Edge Cases

- **Readiness check**: its 503 keeps the body that feature 001 defined (AC-01.7). It is a result, not an error, and the only 4xx or 5xx answer of the API in another format.
- **A JSON body that is a bare value** (`"text"`, `42`): answered as in AC-06.2, because an operation takes only an object or a list.
- **An empty body that is declared as JSON**: it counts as an empty object (`{}`), so an operation that needs fields names each one that is missing.
- **A body that is not declared as JSON** (for example a form): it counts as no body. An operation that needs one answers as in AC-06.4, with one entry for the whole body.
- **An address with a broken percent code** (`/%FF`): status 400 with code `REQUEST_REJECTED`, because there is no field to name. Known limit: the answer carries the correlation ID, but there is no request line, because the request is refused before the logger sees it.
- **A `HEAD` request that fails**: it gets the status and the headers of the error but no body, as HTTP requires.
- **A failure after part of the answer was sent**: the format can no longer be used. The cause is logged as in AC-06.5 and the connection is closed, so the client can tell that the answer is incomplete.
- **Something that is not valid HTTP** (such as a line break inside a header): the HTTP server refuses it with a bare 400 before the API sees it, as in feature 001.
- **`LOG_LEVEL=fatal`**: the cause of a 500 is an `error` line, so it is not written, which is what an operator who sets this level asks for.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: Every 4xx and 5xx answer of the API, except the readiness check's 503, MUST be a problem details object with the content type `application/problem+json` and exactly these fields: `status` (same as the HTTP status), `title` (a fixed text for each code), `code`, `correlationId` (same as the `X-Correlation-Id` header), and where they apply `detail` and `errors`. No code of this story has a `detail` (AC-06.1 to AC-06.5, AC-06.7).
- **FR-002**: `code` MUST be stable: clients act on it, never on `title` or `detail`. This story defines the codes below; a later story adds the ones it needs (AC-06.1 to AC-06.5).

  | Code                | Status    | Meaning                                                          |
  | ------------------- | --------- | ---------------------------------------------------------------- |
  | `VALIDATION_FAILED` | 400       | The body is not valid JSON, or fields in the request are invalid |
  | `NOT_FOUND`         | 404       | The address or the thing it names does not exist                 |
  | `PAYLOAD_TOO_LARGE` | 413       | The body is over the limit                                       |
  | `REQUEST_REJECTED`  | other 4xx | The framework refused the request for another reason             |
  | `INTERNAL_ERROR`    | 500       | Something unexpected failed inside the API                       |

- **FR-003**: `errors` MUST be present with at least one entry when `code` is `VALIDATION_FAILED`, and absent for every other code. Each entry has a `field` (its path, or empty for the whole body) and a `message`, and a field has at most one entry (AC-06.2, AC-06.4).
- **FR-004**: The API MUST accept request bodies only as JSON, up to 100 KB (102,400 bytes) (AC-06.3).
- **FR-005**: The API MUST offer one way for an operation to check its input before it runs. Where the contract of the operation allows no other fields, a field it does not know MUST be reported like any invalid field (AC-06.4).
- **FR-006**: An unexpected failure MUST be answered without any information about its cause, and the cause MUST be logged with the correlation ID (AC-06.5).
- **FR-007**: The API MUST NOT write the data of a failed database call to a log line or an answer, whichever way the database or its client puts it in the error (AC-06.6).
- **FR-008**: The checks of a request body MUST run after the request has its correlation ID and its log line, so a refused body is as traceable as any other request (AC-06.7).

## Success Criteria _(mandatory)_

- **SC-001**: One piece of client code can read every error: all error answers in the test suite, except the readiness check's 503, pass one shared check of the format.
- **SC-002**: From an error answer alone, one search for its correlation ID finds the request line and, for a 500, the cause.
- **SC-003**: The logs and answers of all database failures in the test suite contain 0 of the values that were being written.

## Out of Scope

- The codes, answers and headers for a missing login or a missing right (`UNAUTHORIZED`, `FORBIDDEN`): TASK-009 and TASK-010. The codes for one feature only, such as `EMAIL_ALREADY_REGISTERED`: the story that needs them.
- Keeping passwords and tokens out of the logs in general: TASK-007 and TASK-013. This story covers only what errors carry.
- Text a caller puts in the address or in a header, which the request line logs as it was sent: TASK-013.
- Showing errors to a person in the web app: Phase 3.
- Translated texts. `title`, `detail` and `message` are English.

## Assumptions

- No endpoint has a body or a rule for its input yet, so AC-06.4 to AC-06.6 are proven with operations that exist only in the tests. TASK-007 is the first real user.
- The limit of 100 KB is the framework's default. No planned request comes near it.
- Correlation IDs work as in feature 001 (AC-01.8) and do not change.

## Where this comes from

The documents of feature 002 had no criterion for the format, so all codes here are new.

| Here                                        | Old item in `specs/002-user-auth/` (version of `feature/002-impl`)                                                                    |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| AC-06.1, AC-06.2, AC-06.3, AC-06.5, AC-06.7 | Edge case "every error response uses the standard error format and carries the correlation ID", and the assumption that introduces it |
| AC-06.4                                     | The shared part of AC-02.3 and AC-02.4. Their fields and rules follow in TASK-007                                                     |
| AC-06.6                                     | FR-005, "the errors that the database and its client raise". Values that cannot be converted are new: the old code did not cover them |
