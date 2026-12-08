# ADR 0002: Repository checks as a fourth test type

- **Status**: Accepted
- **Date**: 2026-12-08
- **Feature**: [001-monorepo-foundation](../../specs/001-monorepo-foundation/plan.md)

## Context

Principle III requires every acceptance criterion to have a passing test whose name contains its AC code. [TS-TEST-002](../coding-standards.md#ts-test-002-four-test-types) allowed exactly three test types: API unit, API integration, and Playwright E2E (from Phase 5).

Feature `001` has acceptance criteria about the repository itself, not product behaviour: gates fail on violations (AC-01.11–01.15), the workspace builds and caches (AC-01.1–01.4), Compose starts the database (AC-01.5), line endings and templates (AC-01.18–01.22), and the web placeholder page serves (AC-01.9, before Playwright exists). None of these fit the three existing types. During clarification the team chose automated tests for everything that runs on a machine (spec Clarifications Q3, Q4).

## Decision

Add a fourth test type to TS-TEST-002, the **repository check**:

- Jest tests in `tests/repo/**/*.check.ts`, in the workspace package `@stagepass/repo-checks`.
- They run real commands as child processes and assert on exit codes and output, or they read repository files.
- Deliberate-violation fixtures live in `tests/repo/fixtures/` and are excluded from the real gates.
- They run after the other tests (`pnpm test` = `turbo run test`, then `pnpm run test:repo`), because some of them run Turborepo themselves.
- They never test product behaviour, which stays in unit, integration and E2E tests.

## Consequences

- Repository ACs keep the same "AC code in a passing test name" traceability as product ACs.
- The `test` job is slower, since some checks build packages or start containers. That's acceptable within SC-002 (pipeline under 10 minutes), and it's the first thing to optimise if the budget is threatened.
- When Playwright arrives in Phase 5, the web smoke check may be replaced by an E2E test. The AC code then moves to that test.

## Alternatives considered

- **A one-off deviation recorded only in the plan**: leaves the standard out of date, and the next tooling feature would hit the same conflict.
- **Manual evidence instead of tests**: weakens Principle III for a whole class of ACs.
