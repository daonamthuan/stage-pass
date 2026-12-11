# Feature Specification: Monorepo Foundation

**Feature Branch**: `feature/001`

**Created**: 2026-12-08

**Status**: Approved (merged in #4); implementation in progress

**Input**: User description: "let starts the next task" — the next roadmap item is Phase 0 — Foundation ([roadmap](../roadmap.md#phase-0--foundation--v010)): monorepo skeleton, local infrastructure, CI quality gates, code-style tooling and repository templates. Authentication (also Phase 0) is a separate feature (`002`).

## Context

StagePass has a constitution, coding standards and a roadmap but no runnable code yet. Every later feature depends on a shared foundation: a workspace that holds the API, the web app and the shared contracts; a one-command local environment; and automated quality gates that enforce the Definition of Done on every pull request. This feature delivers that foundation and nothing else. It ships no customer-facing behaviour beyond health checks that prove the pieces are wired together.

The "users" of this feature are the **contributors** (developers and reviewers) and, indirectly, the **operators** who need to know the API is up.

All acceptance criteria belong to story **US-01** and are numbered `AC-01.N` across the sub-stories below.

## Clarifications

### Session 2026-12-08

- Q: Should the API have one health check, or separate liveness and readiness checks? → A: Two checks — a liveness check (process up, never touches the database) and a readiness check (database reachable, "service unavailable" when not).
- Q: When a caller sends its own `X-Correlation-Id`, should the API accept any value or only an expected format? → A: Accept any value the caller sends, unchanged.
- Q: How are the pipeline and repository acceptance criteria verified? → A: Mixed — automated tests named with AC codes for everything that runs locally or in CI (gate commands against fixtures with deliberate violations, line-ending and template checks); recorded manual evidence, linked from a verification file in the spec folder, only for GitHub-only behaviour (AC-01.16 and the jobs shown on the pull request).
- Q: What kind of test proves AC-01.9 (the web placeholder page renders)? → A: An HTTP smoke test with the existing test runner: start the built web app, request the home page, and assert a success status and the placeholder text.
- Q: Should docs-only pull requests run every gate or skip unaffected jobs? → A: Always run every gate on every pull request; unchanged packages reuse cached results.
- Q: Should there be one environment file or one per workspace? → A: One per process that reads configuration: the root `.env` for local infrastructure (Compose) and `apps/api/.env` for the API, each with a committed `.env.example` next to it. The web app gets one only when it needs its first setting.

### Session 2026-12-13

- Q: Does AC-01.8's per-request log line have to appear at every `LOG_LEVEL`? (raised by the CodeRabbit review of PR #14) → A: No. The per-request line is an `info` line, so it is written when `LOG_LEVEL` is `info` or more verbose (`debug`, `trace`). At `warn` and stricter levels it is filtered out like any other `info` line, which is what an operator who raises the level asks for; the response still carries the `X-Correlation-Id` header.

## User Scenarios & Testing _(mandatory)_

### User Story 1 — Get a working workspace from a fresh clone (Priority: P1)

As a contributor, I want to clone the repository, install dependencies once, and build, test and run every app with single root-level commands, so I can start on a feature without hand-assembling the project.

**Why this priority**: Nothing else (CI, auth, booking) can be built or verified until the workspace exists and builds.

**Independent Test**: On a clean machine with only the documented prerequisites, follow the README from clone to "all checks pass" without any undocumented step.

**Acceptance Scenarios**:

1. **AC-01.1** **Given** a fresh clone and the documented prerequisites, **When** I run the single documented install command, **Then** dependencies for every workspace package install without errors and the lockfile is unchanged.
2. **AC-01.2** **Given** an installed workspace, **When** I run the root build command, **Then** the API app, the web app and the contracts package all build successfully.
3. **AC-01.3** **Given** an installed workspace, **When** I run the root test command, **Then** the tests of every package run and pass, and the output shows which package each result belongs to.
4. **AC-01.4** **Given** the workspace, **When** I run the same root command a second time without changing any file, **Then** unchanged packages are not rebuilt (results are reused) and the command finishes faster than the first run.

---

### User Story 2 — Run the system locally with one command (Priority: P1)

As a contributor, I want to start the local infrastructure and the API with one command each, and see that the API is healthy and connected to its database, so I can develop and run integration tests against real dependencies.

**Why this priority**: Integration tests against a real database are mandatory (Principle III); a running API is the base every feature extends.

**Independent Test**: Start the local infrastructure, start the API, and call the liveness and readiness checks; stop the database and call both again.

**Acceptance Scenarios**:

1. **AC-01.5** **Given** a container runtime is running, **When** I run the documented infrastructure start command, **Then** a database instance starts, becomes ready, and is reachable using only the values from the root example environment file.
2. **AC-01.6** **Given** the infrastructure is running and the API is started, **When** a client requests the readiness check, **Then** it receives a success response that reports the service as ready and the database as reachable.
3. **AC-01.7** **Given** the API is running but the database is unreachable, **When** a client requests the readiness check, **Then** it receives a "service unavailable" response that names the database as the failing dependency.
   - **AC-01.23** **Given** the API process is running and the database is unreachable, **When** a client requests the liveness check, **Then** it still receives a success response, and the liveness check never contacts the database.
4. **AC-01.8** **Given** any request to the API, **When** the API handles it, **Then** the API writes one structured (machine-parseable) log line for the request that contains a correlation ID, reusing the caller's `X-Correlation-Id` value unchanged (no format check) when one is sent and generating a new one otherwise, and returns that ID in the response's `X-Correlation-Id` header. The log line is written when `LOG_LEVEL` is `info` or more verbose; at stricter levels it is not, and the header is still returned (Clarification 2026-12-13).
5. **AC-01.9** **Given** the web app is started, **When** I open its home page, **Then** a minimal placeholder page renders without errors.

---

### User Story 3 — Quality gates block bad changes (Priority: P1)

As a reviewer, I want every pull request to run lint, format check, typecheck, tests and the contract check automatically, and to be blocked from merging when any of them fails, so the Definition of Done is enforced by the pipeline rather than by memory.

**Why this priority**: The constitution's Definition of Done requires green CI; without it no later feature can be called done.

**Independent Test**: Open pull requests that each break one gate and confirm that gate fails and the merge is blocked (a second gate may also catch the same break, because the gates check each other; `verification.md` lists which); open a clean pull request and confirm all gates pass.

**Acceptance Scenarios**:

1. **AC-01.10** **Given** a pull request with no rule violations, **When** the pipeline runs, **Then** the lint, format check, typecheck, test and contract check jobs all pass.
2. **AC-01.11** **Given** a pull request that violates a lint rule from the coding standards, **When** the pipeline runs, **Then** the lint job fails and names the file and rule.
3. **AC-01.12** **Given** a pull request containing a file that is not formatted to the project style, **When** the pipeline runs, **Then** the format check job fails and names the file.
4. **AC-01.13** **Given** a pull request that introduces a type error, **When** the pipeline runs, **Then** the typecheck job fails.
5. **AC-01.14** **Given** a pull request with a failing test, **When** the pipeline runs, **Then** the test job fails.
6. **AC-01.15** **Given** a pull request where the API's actual responses no longer match the API contract (e.g. the readiness check returns a field or status the contract does not define), **When** the pipeline runs, **Then** the contract check job fails and reports the mismatch.
7. **AC-01.16** **Given** any of the jobs above has failed, **When** someone tries to merge the pull request into `main`, **Then** the merge is blocked.
8. **AC-01.17** **Given** a pull request whose tests need a real database, **When** the pipeline runs, **Then** those tests run against a real, disposable database instance (not a mock) and the instance is removed afterwards.

---

### User Story 4 — Consistent style and files across editors and OSes (Priority: P2)

As a contributor on any operating system and editor, I want shared style and editor settings so that my changes produce no whitespace, line-ending or formatting noise in diffs.

**Why this priority**: Important for clean reviews, but the project still works without it for a short time.

**Independent Test**: On Windows and on Linux/macOS, edit and save a file, run the local format and lint commands, and check that the diff contains only the intended change.

**Acceptance Scenarios**:

1. **AC-01.18** **Given** a contributor on Windows with default Git settings, **When** they check out the repository and commit a text file, **Then** the committed file uses LF line endings.
2. **AC-01.19** **Given** the repository, **When** I run the root format command, **Then** every source file is formatted to the rules in the coding standards (§7), and generated files, lockfiles, the changelog and vendored Spec Kit files are left untouched.
3. **AC-01.20** **Given** the repository, **When** I run the root lint command, **Then** the rules from the coding standards (§7) are applied to every package, with the web app using the shared root rules plus its framework-specific rules.

---

### User Story 5 — Repository templates guide every change (Priority: P3)

As a contributor, I want issue and pull request templates that ask for the information the SDD workflow needs, so stories and PRs arrive complete.

**Why this priority**: Improves workflow quality; does not block building.

**Independent Test**: Open a new issue and a new pull request in the repository and check that the templates appear with the required sections.

**Acceptance Scenarios**:

1. **AC-01.21** **Given** the repository, **When** a contributor opens a new user-story issue, **Then** the template asks for the story ("As a … I want … so that …"), acceptance criteria with `AC-NN.M` codes, and a link to the spec.
2. **AC-01.22** **Given** the repository, **When** a contributor opens a pull request, **Then** the template asks for the linked spec, the AC codes covered, and a Definition of Done checklist matching the constitution.

---

### Edge Cases

- A contributor has a different major version of the runtime or package manager than the documented one: the install command fails early with a message naming the required version, instead of producing a half-working workspace.
- The database port is already in use on the contributor's machine: the port is configurable through the root environment file, and the README says how, including the matching change to the database URL in the API's environment file.
- The API's `.env` file is missing: the API refuses to start and names the missing variables, instead of starting with silent defaults.
- A pull request only changes documentation: every gate still runs (no path-based skipping), reuses cached results for the unchanged packages, and passes, so the required checks always report and the merge is not blocked.
- A caller sends an unusual `X-Correlation-Id` (very long, or containing spaces or quotes): the API reuses it unchanged and echoes it back; because logs are structured, the value stays inside its own log field and cannot create a separate log line. A value containing a line break is not valid HTTP: the server rejects the request with 400 before the API handles it, so nothing about it is logged.
- Two CI runs execute at once: each uses its own disposable database, so they cannot interfere.
- A file was committed with CRLF line endings before the attributes file existed: renormalisation is documented and applied once in this feature.

## Requirements _(mandatory)_

### Functional Requirements

**Workspace**

- **FR-001**: The repository MUST be one workspace containing at least three packages: the API app, the web app and the shared contracts package, laid out as `apps/api`, `apps/web` and `packages/contracts`.
- **FR-002**: The workspace MUST expose root-level commands for install, build, test, lint, format, format check, typecheck and contract check that run across every package.
- **FR-003**: Root commands MUST reuse results for packages whose inputs have not changed.
- **FR-004**: The workspace MUST pin the required runtime and package-manager versions and fail installation with a clear message when they don't match.

**Local environment and API skeleton**

- **FR-005**: The repository MUST provide a one-command local infrastructure definition that starts the database used by the API (and nothing that the roadmap introduces in later phases).
- **FR-006**: Each process that reads configuration MUST have its own example environment file next to it (the repository root for local infrastructure, `apps/api` for the API), with placeholder values for every required setting. The two files MUST agree on the database connection values. Real environment files and real secrets MUST NOT be committed.
- **FR-007**: The API MUST validate its configuration at start-up and refuse to start, naming each missing or invalid setting.
- **FR-008**: The API MUST expose two unauthenticated health checks: a **liveness** check that reports only that the process is running and never contacts the database (AC-01.23), and a **readiness** check that reports overall status and database reachability (AC-01.6, AC-01.7).
- **FR-009**: The API MUST write structured logs and attach a correlation ID to each request as described in AC-01.8.
- **FR-010**: The web app MUST render a minimal placeholder page; no further UI is in scope. AC-01.9 is verified by an HTTP smoke test that starts the built web app, requests the home page, and asserts a success status and the placeholder text; no component-testing or browser-testing tool is added in this feature.

**Contracts**

- **FR-011**: The contracts package MUST hold the API contract file (`packages/contracts/openapi.yaml`), and both health checks MUST be defined in it before it is implemented (Principle II).
- **FR-012**: API types used by the server MUST be generated from the contract, not hand-written.
- **FR-013**: An automated contract check MUST verify that the running API's responses match the contract.

**Quality gates**

- **FR-014**: The pipeline MUST run lint, format check, typecheck, tests and the contract check on every pull request and every push to `main`, whatever files changed; jobs MUST NOT be skipped by path filters.
- **FR-015**: Each gate MUST be a separately reported job so a failure names the gate that failed.
- **FR-016**: `main` MUST require all gates to pass before a merge is allowed.
- **FR-017**: Tests that need a database MUST run against a real, disposable instance started by the test run itself.

**Style and repository hygiene**

- **FR-018**: The repository MUST include the formatter, linter, editor and Git attribute configurations defined in the coding standards §7, applied to all packages.
- **FR-019**: The repository MUST include issue templates (user story, bug) and a pull request template as described in AC-01.21 and AC-01.22.
- **FR-020**: The README MUST document prerequisites, the install, start, test and check commands, which environment file holds which settings, and how to change the database port in both files.

**Verification of pipeline and repository ACs**

- **FR-021**: Each pipeline and repository AC that can run on a machine (AC-01.10–01.15, AC-01.18–01.22) MUST have an automated test whose name contains the AC code (AC-01.17 is covered by an API integration test). Gate ACs (AC-01.11–01.15) are tested by running the gate's command against fixture files that contain one deliberate violation each and asserting that the command fails and names the file or problem; the fixtures are excluded from the real gates.
- **FR-022**: Behaviour that exists only on GitHub — merge blocking (AC-01.16) and each gate appearing as its own job on the pull request (FR-015) — MUST be verified manually once, with the evidence (links to the runs or pull requests) recorded in `specs/001-monorepo-foundation/verification.md`.

### Key Entities

- **Health status**: The result of a health check. Liveness reports only that the process is up. Readiness reports an overall status (ready / not ready) and the status of each dependency (currently only the database).
- **Correlation ID**: An identifier attached to one request and to every log line written while handling it; supplied by the caller or generated by the API.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: A new contributor goes from a fresh clone to a passing local test run in under 15 minutes, following only the README (excluding download time for prerequisites).
- **SC-002**: The full pull-request pipeline finishes in under 10 minutes for a change to one package.
- **SC-003**: A second run of the root build with no changes finishes in under 25% of the time of the first run.
- **SC-004**: 100% of the deliberately broken pull requests in the verification set (one per gate) are blocked, and 0 clean pull requests are blocked.
- **SC-005**: The liveness check always answers in under 1 second. The readiness check answers in under 1 second when the database is reachable and reports failure in under 5 seconds when it is not.
- **SC-006**: Formatting and linting the whole repository on a clean checkout produces 0 changes and 0 errors.

## Assumptions

- The tool choices are fixed by the constitution ([tech-stack §1.1](../tech-stack.md#11-confirmed)); this spec names the capabilities and the plan names the tools. The one open choice — which contract-check tool to use (Prism or Schemathesis) — is decided in `plan.md`, as the tech stack requires.
- Only the database is part of local infrastructure in this phase. Cache, broker and mail catcher are added in their own phases (Principle V).
- The liveness and readiness checks are the only API endpoints in this feature. Authentication, events and every other capability are later features.
- The web app only needs a placeholder page; its real UI arrives in Phase 5.
- Branch protection on `main` is configured in the GitHub repository settings by the repository owner; this feature documents the required settings and verifies them manually (FR-022), but cannot change them from code.
- The following Phase 0 items are **out of scope here** and are tracked separately: the authentication feature (`002`), the GitHub Projects board, C4 diagrams, the initial ERD and the test plan. release-please is set up by `chore/release-please`, which is merged before this feature, so this feature's changelog entry comes from its Conventional Commits. ADRs needed for decisions taken in this feature's plan (e.g. the contract-check tool) are in scope.
- Contributors may use Windows, macOS or Linux; CI runs on Linux.
