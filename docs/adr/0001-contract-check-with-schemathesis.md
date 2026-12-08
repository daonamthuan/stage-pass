# ADR 0001: Contract check with Schemathesis

- **Status**: Accepted
- **Date**: 2026-12-08
- **Feature**: [001-monorepo-foundation](../../specs/001-monorepo-foundation/plan.md)

## Context

Principle II (Contract-First) requires CI to fail when the API drifts from `packages/contracts/openapi.yaml`. [tech-stack §1.1](../../specs/tech-stack.md#11-confirmed) lists two candidates for this check, **Prism** or **Schemathesis**, and leaves the choice to the Phase 0 CI plan. AC-01.15 requires the check to fail when a response has a field or status the contract does not define.

## Decision

Use **Schemathesis** (major version 4), run from its official Docker image against the running API in the CI `contract` job and in `pnpm contract:check`.

- Checks: `status_code_conformance`, `content_type_conformance`, `response_schema_conformance`, `response_headers_conformance`.
- `not_a_server_error` is not used, because the readiness check returns 503 by design when a dependency is down.
- Response schemas in the contract set `additionalProperties: false`, so an undocumented field is a contract failure.

## Consequences

- Every operation in the contract is exercised, even one that no other test calls. With Prism, coverage would depend on which requests other tests happen to send through its proxy.
- Schemathesis generates many requests per operation, including edge-case inputs. As endpoints with bodies arrive, they must document their 4xx responses or the check fails. That's intended: it keeps error responses in the contract.
- CI needs Docker, not a Python toolchain. Contributors running `pnpm contract:check` locally need Docker, which they already need for Compose and Testcontainers.
- The run time grows with the number of operations. If the `contract` job threatens SC-002 (pipeline under 10 minutes), limit the examples per operation rather than dropping operations.

## Alternatives considered

- **Prism validation proxy**: Node-based and simple, but only validates traffic routed through it, so untested endpoints go unchecked.
- **Dredd**: no longer actively maintained.
