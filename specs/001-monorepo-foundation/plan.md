# Implementation Plan: Monorepo Foundation

**Branch**: `feature/001` | **Date**: 2026-12-08 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/001-monorepo-foundation/spec.md`

## Summary

Create the Phase 0 foundation that every later feature builds on:

- a pnpm + Turborepo workspace with `apps/api` (NestJS), `apps/web` (Next.js placeholder), `packages/contracts` (OpenAPI + generated types) and `tests/repo` (repository checks)
- a one-command Postgres via Docker Compose
- an API skeleton with Zod-validated config, Pino JSON logs with a correlation ID, and liveness and readiness checks
- a GitHub Actions pipeline with five separate required gates: lint, format, typecheck, test and contract (Schemathesis)
- the ESLint, Prettier, EditorConfig and Git-attribute setup from coding standards §7
- issue and pull request templates

Every AC is proven by a test named with its code. Only GitHub-only behaviour (AC-01.16, FR-015) is evidenced by hand. Details are in [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript 6.0 on Node.js 26 LTS

**Primary Dependencies**:

- workspace: pnpm 12, Turborepo 2
- API: NestJS 12, Prisma 7 with `@prisma/adapter-pg`, Zod 4, Pino via `nestjs-pino`
- web: Next.js 16, React 19, Tailwind CSS 4
- contracts: `openapi-typescript` 7
- code quality: ESLint (flat config) with typescript-eslint, Prettier

**Storage**: PostgreSQL 18 (Docker Compose locally, Testcontainers in tests). No tables in this feature.

**Testing**:

- Jest 30 with `ts-jest`
- Supertest 7 and Testcontainers 12 (`@testcontainers/postgresql`) for integration tests
- Schemathesis 4 (Docker) for the contract check
- the new repository-check type (`tests/repo/**/*.check.ts`)

**Target Platform**: Linux containers in CI and on servers. Contributors on Windows, macOS or Linux with Docker.

**Project Type**: Web service and web app in one monorepo.

**Performance Goals**:

- SC-002: the pipeline takes under 10 minutes for a one-package change
- SC-003: a cached rebuild takes under 25% of a cold build
- SC-005: liveness answers in under 1 s; readiness reports failure in under 5 s

**Constraints**:

- No technology outside tech-stack §1.1, apart from supporting libraries that integrate a listed technology (marked in research.md).
- No Redis, Kafka or other later-phase infrastructure (Principle V).
- No path-filtered CI jobs (Clarification Q5).

**Scale/Scope**:

- 4 workspace packages
- 2 HTTP endpoints
- 5 CI jobs
- 23 ACs (AC-01.1 to AC-01.23)

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-check after Phase 1 design._

| Principle / gate                      | Pre-research | Post-design | Notes                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------- | ------------ | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I. Spec is the source of truth        | ✅           | ✅          | The spec is clarified with 0 open markers. It must be merged before implementation starts.                                                                                                                                                                                                                                                                        |
| II. Contract-first                    | ✅           | ✅          | Both health endpoints are defined in [contracts/openapi.yaml](contracts/openapi.yaml), mirrored to `packages/contracts/openapi.yaml`. Types are generated (R7). CI contract check (R6, [ADR 0001](../../docs/adr/0001-contract-check-with-schemathesis.md)). No events, so no AsyncAPI change (AsyncAPI arrives in Phase 3).                                      |
| III. Every AC is tested               | ⚠️           | ✅          | The repository and web ACs fit none of the three test types in TS-TEST-002. Resolved by amending TS-TEST-002 with a fourth type, the repository check ([ADR 0002](../../docs/adr/0002-repository-check-test-type.md)), agreed with the project owner during planning. The DB integration tests use real Postgres via Testcontainers. See the AC → test map below. |
| IV. Correctness before performance    | ✅           | ✅          | No booking logic in this feature.                                                                                                                                                                                                                                                                                                                                 |
| V. Evolve in stages; listed tech only | ✅           | ✅          | Stage A, Postgres only. All tools come from tech-stack §1.1. Supporting libraries (`nestjs-pino`, `pino-http`, `pino`, `ts-jest`, `@prisma/adapter-pg`, `pg`) integrate listed technologies and add no new capability. The Schemathesis choice is the one tech-stack §1.1 delegates to this plan.                                                                 |
| VI. Explicit state machines           | ✅           | ✅          | No stateful aggregates.                                                                                                                                                                                                                                                                                                                                           |
| VII. Reliable messaging               | ✅           | ✅          | No messaging.                                                                                                                                                                                                                                                                                                                                                     |
| VIII. Observability is part of done   | ✅           | ✅          | Pino JSON logs with a correlation ID on every request (AC-01.8). Metrics and tracing arrive in Phase 6, per the roadmap.                                                                                                                                                                                                                                          |
| IX. Simplicity and scope              | ✅           | ✅          | No Terminus or extra config library. The UI is one placeholder page. Auth, C4, ERD, the test plan and the Projects board are deferred; release-please comes from `chore/release-please` (spec Assumptions).                                                                                                                                                       |
| Security and configuration            | ✅           | ✅          | Only the two `.env.example` files (root, `apps/api`) are committed; real `.env` files are git-ignored and checked (FR-006). Config is validated at start-up (SEC-INPUT-001). The health checks are deliberately unauthenticated and return no connection details (data-model.md). Auth headers are redacted in logs (SEC-LOG-001).                                |
| Quality gates and Definition of Done  | ✅           | ✅          | This feature creates those gates. ADRs 0001 and 0002 are written. TS-TEST-002 is amended. `CHANGELOG.md` is generated by release-please, which `chore/release-please` sets up before this PR merges. CodeRabbit installation and review are evidenced in `verification.md` (T036, T045).                                                                          |

**Result**: PASS, with one justified deviation (Principle VIII, see Complexity Tracking).

## AC → test map

Test types follow [TS-TEST-002](../../docs/coding-standards.md#ts-test-002-four-test-types). Every test name starts with its AC code.

| AC       | Type                      | Where                                                                        | What the test does                                                                                                                                                                                                                                                                                        |
| -------- | ------------------------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-01.1  | Repository check          | `tests/repo/workspace.check.ts`                                              | `pnpm install --frozen-lockfile` exits 0, and `git status --porcelain pnpm-lock.yaml` is empty                                                                                                                                                                                                            |
| AC-01.2  | Repository check          | `tests/repo/workspace.check.ts`                                              | `turbo run build` exits 0, and the build output of each of the three packages exists                                                                                                                                                                                                                      |
| AC-01.3  | Repository check          | `tests/repo/workspace.check.ts`                                              | A cached re-run of `turbo run test` has a result line prefixed with each package that defines a `test` script, including `@stagepass/api`                                                                                                                                                                 |
| AC-01.4  | Repository check          | `tests/repo/workspace.check.ts`                                              | A forced `turbo run build --filter=@stagepass/contracts` followed by a normal run: the second reports a cache hit for every task                                                                                                                                                                          |
| AC-01.5  | Repository check          | `tests/repo/compose.check.ts`                                                | `docker compose up -d --wait` (its own project name and a free port) makes Postgres accept a connection built from the root `.env.example` values                                                                                                                                                         |
| AC-01.6  | Integration               | `apps/api/test/health.int-spec.ts`                                           | Readiness returns 200 `ready` with `database: up`, in under 1 s (SC-005)                                                                                                                                                                                                                                  |
| AC-01.7  | Integration + unit        | `apps/api/test/health.int-spec.ts`, `apps/api/src/health/*.spec.ts`          | Stop the container; readiness returns 503 `not_ready` with `database: down` in under 5 s. Unit: a probe that never answers reports `timeout` after 3 s                                                                                                                                                    |
| AC-01.23 | Integration               | `apps/api/test/health.int-spec.ts`                                           | With the container stopped, liveness still returns 200 `up`, in under 1 s (SC-005)                                                                                                                                                                                                                        |
| AC-01.8  | Integration + unit        | `apps/api/test/correlation-id.int-spec.ts`, `apps/api/src/logging/*.spec.ts` | A sent ID is echoed unchanged; of repeated headers, only the first is used; a missing ID gets a UUID; one captured log line per request carries `correlationId`; at `LOG_LEVEL=warn` the header is still returned and no request line is written; a header with a line break gets 400 and is never logged |
| AC-01.9  | Repository check          | `tests/repo/web-smoke.check.ts`                                              | `next start` on a free port; `GET /` returns 200 with a "StagePass" heading and "Coming soon."                                                                                                                                                                                                            |
| AC-01.10 | Repository check + manual | `tests/repo/workflow.check.ts`, `verification.md`                            | The workflow has the five jobs and the `pull_request` / `push: main` triggers, with no `paths` filters. Manual: a green PR run.                                                                                                                                                                           |
| AC-01.11 | Repository check          | `tests/repo/gates.check.ts`                                                  | ESLint on a fixture with a coding-standard violation fails and names the file and rule                                                                                                                                                                                                                    |
| AC-01.12 | Repository check          | `tests/repo/gates.check.ts`                                                  | `prettier --check` on an unformatted fixture fails and names the file                                                                                                                                                                                                                                     |
| AC-01.13 | Repository check          | `tests/repo/gates.check.ts`                                                  | `tsc --noEmit -p` on a fixture tsconfig with a type error fails                                                                                                                                                                                                                                           |
| AC-01.14 | Repository check          | `tests/repo/gates.check.ts`                                                  | Jest on a fixture with a failing test fails                                                                                                                                                                                                                                                               |
| AC-01.15 | Repository check          | `tests/repo/contract.check.ts`                                               | Schemathesis against the API with a drifted fixture contract fails and reports the mismatch, while the real contract passes                                                                                                                                                                               |
| AC-01.16 | Manual                    | `verification.md`                                                            | One throwaway PR per gate is blocked from merging                                                                                                                                                                                                                                                         |
| AC-01.17 | Integration               | `apps/api/test/health.int-spec.ts`                                           | The test's own Testcontainers Postgres is used, and it is gone after teardown                                                                                                                                                                                                                             |
| AC-01.18 | Repository check          | `tests/repo/files.check.ts`                                                  | `.gitattributes` has `* text=auto eol=lf`; `git ls-files --eol` shows no `i/crlf`                                                                                                                                                                                                                         |
| AC-01.19 | Repository check          | `tests/repo/files.check.ts`                                                  | `prettier --check .` passes, and `.prettierignore` covers the required paths                                                                                                                                                                                                                              |
| AC-01.20 | Repository check          | `tests/repo/files.check.ts`                                                  | `eslint --print-config` for an API file and a web file contains the root rules, and the web file also has the Next.js and React Hooks rules                                                                                                                                                               |
| AC-01.21 | Repository check          | `tests/repo/templates.check.ts`                                              | The user-story issue form has story, AC-code and spec-link fields                                                                                                                                                                                                                                         |
| AC-01.22 | Repository check          | `tests/repo/templates.check.ts`                                              | The PR template has spec link, AC codes and every Definition of Done item from the constitution                                                                                                                                                                                                           |

Config validation (FR-007) has its own unit tests in `apps/api/src/config/*.spec.ts`, labelled with FR-007 because no AC covers it. FR-006 has a repository check in `tests/repo/files.check.ts`: real `.env` files are git-ignored, and the two `.env.example` files agree on the database values.

## Project Structure

### Documentation (this feature)

```text
specs/001-monorepo-foundation/
├── spec.md
├── plan.md              # this file
├── research.md          # decisions R1–R13
├── data-model.md        # response shapes, correlation ID, config schema
├── quickstart.md        # manual validation guide
├── contracts/
│   └── openapi.yaml     # mirrors packages/contracts/openapi.yaml
├── checklists/
│   └── requirements.md
├── verification.md      # created during implementation (FR-022)
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
.github/
├── workflows/ci.yml                 # lint, format, typecheck, test, contract
├── ISSUE_TEMPLATE/{user-story.yml, bug.yml, config.yml}
└── pull_request_template.md
apps/
├── api/                             # @stagepass/api (NestJS)
│   ├── .env.example                 # API settings (DATABASE_URL, API_PORT, LOG_LEVEL, NODE_ENV)
│   ├── prisma/schema.prisma         # datasource + generator, no models
│   ├── src/
│   │   ├── main.ts
│   │   ├── app.module.ts
│   │   ├── config/                  # Zod env schema + loader (+ .spec.ts)
│   │   ├── generated/prisma/        # Prisma client (git-ignored, from pnpm generate)
│   │   ├── logging/                 # nestjs-pino setup, correlation-ID genReqId, LOG_DESTINATION token and module (+ .spec.ts)
│   │   ├── database/                # PrismaService, DatabaseModule
│   │   └── health/                  # liveness + readiness controllers, DatabaseHealthIndicator (+ .spec.ts), HealthModule
│   └── test/                        # *.int-spec.ts (Supertest + Testcontainers)
└── web/                             # @stagepass/web (Next.js App Router)
    ├── app/{layout.tsx, page.tsx, globals.css}
    └── eslint.config.mjs            # extends the root config
packages/
└── contracts/                       # @stagepass/contracts
    ├── openapi.yaml                 # source of truth
    ├── generated/                   # openapi-typescript output (git-ignored)
    └── src/index.ts                 # re-exports the generated types
tests/
└── repo/                            # @stagepass/repo-checks
    ├── *.check.ts
    └── fixtures/                    # one deliberate violation per gate
docs/adr/{0001-…, 0002-…}.md
compose.yaml
.env.example                         # Compose settings (POSTGRES_*)
package.json  pnpm-workspace.yaml  turbo.json  .nvmrc  .node-version
tsconfig.base.json
eslint.config.mjs  prettier.config.mjs  .prettierignore
.editorconfig  .gitattributes  .gitignore  .vscode/extensions.json
README.md
```

**Structure decision**: the monorepo layout fixed by the roadmap (`apps/api`, `apps/web`, `packages/contracts`), plus `tests/repo` for the repository-check type from ADR 0002. Each app has its own `tsconfig.json` extending `tsconfig.base.json`, and the test tsconfigs list `"types": ["node", "jest"]` (coding standards §7).

## Implementation notes for `/speckit-tasks`

- **Order**:
  1. Root tooling and `.gitattributes`, then renormalise line endings
  2. Workspace and contracts
  3. API config, logging and database
  4. Health endpoints (contract already exists)
  5. Web placeholder
  6. Compose and the two `.env.example` files
  7. Repository checks and fixtures
  8. CI workflow
  9. Templates
  10. README
  11. Manual verification
- **Test-first** for the health and correlation-ID integration tests.
- **Done already in this planning step**:
  - the TS-TEST-002 amendment and the related ignore entries in `docs/coding-standards.md`
  - ADRs 0001 and 0002
  - `packages/contracts/openapi.yaml`
- **Before this PR merges**: `chore/release-please` is merged (release-please config, manifest and workflow), so the changelog is generated from this feature's Conventional Commits.
- **Owner actions**: configure branch protection on `main` (five required checks, linear history) and install CodeRabbit, then record the evidence in `verification.md`.

## Complexity Tracking

| Violation                                                                            | Why needed                                                                                                                          | Simpler alternative rejected because                                       |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Principle VIII: no traces or metrics yet, only structured logs with a correlation ID | The roadmap (a constitution companion document, which holds the detail) schedules OpenTelemetry, Prometheus and Grafana for Phase 6 | Adding them now would bring in technology ahead of its phase (Principle V) |

The conflict between Principle III and TS-TEST-002 is not listed here: it was resolved by amending the coding standard (ADR 0002), not by a deviation.
