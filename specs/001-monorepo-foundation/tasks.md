---
description: 'Task list for feature 001 — Monorepo Foundation'
---

# Tasks: Monorepo Foundation

**Input**: Design documents from `specs/001-monorepo-foundation/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/openapi.yaml](contracts/openapi.yaml), [quickstart.md](quickstart.md)

**Tests**: Required. Constitution Principle III says every AC needs a passing test whose name starts with its code. The [plan's AC → test map](plan.md#ac--test-map) is the source for every test task below. Test types follow [TS-TEST-002](../../docs/coding-standards.md#ts-test-002-four-test-types). Integration tests for the health checks and the correlation ID are written first (test-first).

**Organization**: Tasks are grouped by user story. Spec stories map to labels as follows:

- US1: workspace
- US2: local run
- US3: quality gates
- US4: style
- US5: templates

All ACs belong to spec story code `US-01`.

**Pace**: per CLAUDE.md, `/speckit-implement` does one task (or one small group of related tasks) at a time and stops for review. Never commit or push unless asked.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: The user story the task belongs to (US1–US5)
- All code follows [docs/coding-standards.md](../../docs/coding-standards.md)

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Root workspace and shared tooling configs that every package and gate uses.

- [x] T001 Create root `package.json` with:
  - name `stagepass`, `private: true`, `"type": "module"`
  - `packageManager` pnpm 12 and `engines` (node `>=26 <27`, pnpm `>=12 <13`), per research R1
  - devDependencies: turbo 2, typescript 6.0 (not 7, see research R1), prettier, eslint, `@eslint/js`, typescript-eslint, eslint-config-prettier, eslint-plugin-simple-import-sort, eslint-plugin-jest, globals

  Also create `pnpm-workspace.yaml` (`apps/*`, `packages/*`, `tests/*`, and `engineStrict: true`; pnpm 12 ignores it in `.npmrc`, research R1), `.nvmrc` and `.node-version` (`26`).

- [x] T002 [P] Create `.gitignore`. Cover `node_modules`, `dist`, `.next`, `.turbo`, `coverage`, `.env` (keep `.env.example`), and `**/generated/` (the contract types and the Prisma client).
- [x] T003 [P] Create `tsconfig.base.json` with strict compiler options shared by all packages (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `moduleResolution: bundler` or `nodenext` per package need, `skipLibCheck`).
- [x] T004 [P] Create `.editorconfig` and `.gitattributes`, exactly as in coding standards §7 "Other Phase 0 files". Add `binary` lines for image and font types.
- [x] T005 [P] Create `prettier.config.mjs` and `.prettierignore`, exactly as in coding standards §7 "Prettier" (including `tests/repo/fixtures/`).
- [x] T006 [P] Create the root `eslint.config.mjs`, exactly as in coding standards §7 "ESLint" (including the `tests/repo/fixtures/**` ignore and the `*.check.ts` test files block).
- [x] T007 Create `turbo.json` with tasks:
  - `generate`, with outputs `generated/**`
  - `build`, depends on `^build` and `generate`, with outputs `dist/**` and `.next/**` (excluding `.next/cache/**`)
  - `typecheck`, depends on `^build` and `generate` (contract types are exported from `dist/`; changed in T035)
  - `test`, depends on `^build` and `generate`, with outputs `coverage/**`

  Give each task explicit `inputs` so unchanged packages are cache hits (research R2). Add root scripts:
  - `build`, `generate`, `typecheck`: `turbo run <task>`
  - `test`: `turbo run test && pnpm run test:repo`
  - `test:repo`: `turbo run build && pnpm --filter @stagepass/repo-checks check` (the build comes from the cache when nothing changed, and guarantees the built output some checks need; research R8)
  - `lint`, `lint:fix`, `format`, `format:check`: as in coding standards §7
  - `contract:check`: added in T034
  - `infra:up`, `infra:down`: added in T022

- [x] T008 Run `pnpm install` to create `pnpm-lock.yaml`, then `git add --renormalize .` once so committed files use LF (spec edge case, research R12). Confirm `pnpm format:check` and `pnpm lint` pass on the existing repository files, and fix any existing Markdown formatting.

**Checkpoint**: The root tooling installs and lint and format run on the existing files.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The four workspace packages exist and build, so every story can add to them.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [x] T009 Create the `@stagepass/contracts` package in `packages/contracts/`:
  - `package.json` with a `generate` script that runs `openapi-typescript openapi.yaml -o generated/openapi.d.ts` (openapi-typescript 7)
  - a `build` that compiles `src/index.ts`, which re-exports the `paths` and `components` types
  - `tsconfig.json`

  `openapi.yaml` already exists and must stay identical to `specs/001-monorepo-foundation/contracts/openapi.yaml`.

- [x] T010 Scaffold the `@stagepass/api` package in `apps/api/` (NestJS 12, Express adapter):
  - `package.json` with scripts `build`, `start` (`node --env-file-if-exists=.env dist/main.js`; `pnpm --filter` runs it inside `apps/api`, and variables already set in the environment win, so CI needs no file; research R10), `typecheck`, and `test` (unit, then integration)
  - `tsconfig.json`, plus `tsconfig.build.json` that excludes tests
  - `src/main.ts`, and `src/app.module.ts` with no feature modules yet
  - a dependency on `@stagepass/contracts` (`workspace:*`)
- [x] T011 Configure Jest 30 with `ts-jest` in `apps/api/`:
  - `jest.config.ts` with two projects: `unit` (`src/**/*.spec.ts`) and `integration` (`test/**/*.int-spec.ts`, with a longer timeout)
  - `"types": ["node", "jest"]` in `apps/api/tsconfig.json`, which includes `src`, `test` and `jest.config.ts` (coding standards §7). ESLint's `projectService` only finds files through `tsconfig.json`, so tests can't live in a separate `tsconfig.spec.json`. `tsconfig.build.json` keeps `"types": ["node"]`, so Jest globals in production code fail the build.
  - devDependencies Supertest 7, `@testcontainers/postgresql` 12
- [x] T012 Create the Prisma setup in `apps/api/prisma/schema.prisma` and `apps/api/prisma.config.ts`: Prisma 7, a PostgreSQL datasource reading `DATABASE_URL`, a client generator, and **no models** (data-model.md). Add the `prisma generate` step to the api `generate` script, and add `@prisma/adapter-pg` and `pg`. Verify whether Prisma 7 loads `apps/api/.env` by itself; if not, run Prisma commands that need the database through `node --env-file-if-exists=.env` (no `dotenv`, research R10). `prisma generate` must work without any `.env`, because CI has none.
- [x] T013 [P] Scaffold the `@stagepass/web` package in `apps/web/`:
  - Next.js 16 App Router, React 19, Tailwind CSS 4
  - `package.json` with scripts `build`, `start` (`next start -p 3001`; a fixed port, because `${VAR}` expansion doesn't work in package scripts on Windows; research R10), `typecheck`
  - `tsconfig.json`, `next.config.ts`, `postcss.config.mjs`
  - `app/layout.tsx` and `app/globals.css`
  - `apps/web/eslint.config.mjs`, which extends the root config with `@next/eslint-plugin-next` (`core-web-vitals`), `eslint-plugin-react-hooks` (`recommended`), `react/no-danger: 'error'`, browser globals, and PascalCase allowed for functions (coding standards §7)
- [x] T014 [P] Scaffold the `@stagepass/repo-checks` package in `tests/repo/`:
  - `package.json` with a `check` script that runs Jest. It is deliberately not named `test`: `turbo run test` would then run the checks inside Turbo, which research R8 rules out (found in T015).
  - `jest.config.ts` with `testMatch` `**/*.check.ts`, `fixtures/` ignored, and a long timeout
  - `tsconfig.json` with `"types": ["node", "jest"]`, excluding `fixtures/`
  - a helper `tests/repo/support/run.ts` that runs a command from the repo root and returns `{ exitCode, stdout, stderr, durationMs }`
  - a helper `tests/repo/support/free-port.ts`

  Checks may assume every package is built, because `test:repo` builds first (T007).

- [x] T015 From the repository root (`package.json`), run `pnpm install`, `pnpm build`, `pnpm typecheck`, `pnpm lint` and `pnpm format:check`, and fix whatever fails so the empty skeleton is green.

**Checkpoint**: The four packages install, generate, build and typecheck, and lint and format are clean.

---

## Phase 3: User Story 1 — Working workspace from a fresh clone (Priority: P1) 🎯 MVP

**Goal**: One install, then root build and test commands that work across all packages and reuse cached results.

**Independent Test**: On a clean clone, `pnpm install --frozen-lockfile`, `pnpm build` (twice) and `pnpm test` succeed, following only the README.

### Tests for User Story 1

- [x] T016 [US1] Write `tests/repo/workspace.check.ts`, with each test name starting with its AC code:
  - `AC-01.1`: `pnpm install --frozen-lockfile` exits 0 and `pnpm-lock.yaml` is byte-for-byte the same before and after (not compared with git, which also sees uncommitted dependency changes; fixed in T043)
  - `AC-01.2`: `turbo run build` exits 0, and `packages/contracts` build output, `apps/api/dist/main.js` and `apps/web/.next/BUILD_ID` exist
  - `AC-01.3`: run `turbo run test` (the root `test` has just run it, so every task is a cache hit and nothing re-runs; `@stagepass/repo-checks` has no `test` script since T015, so no filter is needed); the output has a result line prefixed with each package whose `package.json` defines a `test` script, that list includes `@stagepass/api`, and no line belongs to `@stagepass/repo-checks`
  - `AC-01.4`: run `turbo run build --filter=@stagepass/contracts --force`, then the same command without `--force`; the second reports a cache hit for every task (`FULL TURBO`). Log both durations; SC-003's ratio is measured in T044, not asserted here, to avoid timing flakiness

### Implementation for User Story 1

- [x] T018 [US1] Tune the `turbo.json` `inputs` and `outputs` until AC-01.4 passes reliably, and confirm `engine-strict` blocks the wrong Node major. Record the observed error message for the README (FR-004, spec edge case).

**Checkpoint**: `pnpm test:repo -- workspace` passes: AC-01.1 to AC-01.4 are green.

---

## Phase 4: User Story 2 — Run the system locally with one command (Priority: P1)

**Goal**: Postgres starts with one command. The API validates its config, logs JSON with a correlation ID, and serves the liveness and readiness checks. The web placeholder serves.

**Independent Test**: Follow [quickstart.md](quickstart.md) steps 3 and 4.

### Tests for User Story 2 (write first; they must fail before T024–T029)

- [x] T019 [P] [US2] Write `apps/api/test/health.int-spec.ts`. Start a Testcontainers Postgres 18 per file and boot the Nest app against it with Supertest:
  - `AC-01.6`: `GET /health/ready` returns 200 in under 1 s (SC-005) and the body matches data-model.md `ReadinessResponse.status` = `ready` and `ReadinessResponse.checks.database.status` = `up`
  - `AC-01.7`: after `container.stop()`, it returns 503 within 5 s, with `ReadinessResponse.status` = `not_ready`, `checks.database.status` = `down`, and `checks.database.error` from its enum
  - `AC-01.23`: with the container stopped, `GET /health/live` returns 200 in under 1 s (SC-005) and `LivenessResponse.status` = `up`
  - `AC-01.17`: the test uses its own container, and after teardown the container ID is no longer listed by the Docker client
- [x] T020 [P] [US2] Write `apps/api/test/correlation-id.int-spec.ts`, capturing log output through a test Pino destination:
  - `AC-01.8`: a request with `X-Correlation-Id: demo-123` gets the same value back unchanged; a request without one gets a UUID v4 back (data-model.md `Correlation ID.Source`); exactly one request-completion log line carries `correlationId` equal to the response header; a long value with spaces and quotes is echoed unchanged and stays inside one JSON log line; a header containing a line break, sent over a raw socket, gets 400 from the HTTP server and appears in no log line (spec edge case; Node's HTTP client and server both refuse line breaks in header values). The test overrides the `LOG_DESTINATION` provider (`apps/api/src/logging/log-destination.ts`) with an in-memory stream.
- [x] T021 [P] [US2] Write `tests/repo/compose.check.ts` and `tests/repo/web-smoke.check.ts`:
  - `AC-01.5`: `docker compose -p sp-check-<random> up -d --wait` with `POSTGRES_PORT` set to a free port and the other values from the root `.env.example`; a `pg` client connects; teardown runs `down -v`
  - `AC-01.9`: requires the web build; start `next start` on a free port; `GET /` returns 200 and the body contains "StagePass" and "Coming soon."; the process is killed in teardown

### Implementation for User Story 2

- [x] T022 [P] [US2] Create `compose.yaml` with one `postgres` service (image `postgres:18-alpine`, a `pg_isready` healthcheck, a named volume, port `${POSTGRES_PORT:-5432}:5432`). Create two example files with placeholder values (FR-006, research R10):
  - root `.env.example` with data-model.md `Local infrastructure configuration.POSTGRES_USER`, `Local infrastructure configuration.POSTGRES_PASSWORD`, `Local infrastructure configuration.POSTGRES_DB` and `Local infrastructure configuration.POSTGRES_PORT`; `compose.yaml` reads the same four variables
  - `apps/api/.env.example` with data-model.md `API configuration.DATABASE_URL`, `API configuration.API_PORT`, `API configuration.LOG_LEVEL` and `API configuration.NODE_ENV`, where `DATABASE_URL` follows the data-model.md cross-file rule

  Add the root scripts `infra:up` (`docker compose up -d --wait`) and `infra:down` (`docker compose down`).

- [x] T023 [P] [US2] Write unit tests `apps/api/src/config/env.schema.spec.ts`, named with `FR-007`: a valid env parses; a missing `DATABASE_URL` and an out-of-range `API_PORT` are both reported by name in one error.
- [x] T024 [US2] Implement `apps/api/src/config/env.schema.ts` and `apps/api/src/config/config.module.ts`:
  - a Zod 4 schema for data-model.md `API configuration.DATABASE_URL`, `API configuration.API_PORT`, `API configuration.LOG_LEVEL` and `API configuration.NODE_ENV`
  - a typed `AppConfig` provider
  - in `main.ts`, a validation failure logs one structured error listing every bad variable, then exits with code 1 (FR-007, SEC-INPUT-001)
- [x] T025 [US2] Write the unit test `apps/api/src/logging/correlation-id.spec.ts` (`AC-01.8`): `genReqId` returns the first header value unchanged, and a UUID when the header is absent. Then implement `apps/api/src/logging/correlation-id.ts` and `apps/api/src/logging/logging.module.ts`:
  - nestjs-pino plus pino-http
  - `genReqId` per data-model.md `Correlation ID.Source`, and it sets the `X-Correlation-Id` response header
  - `customAttributeKeys.reqId = 'correlationId'` and `quietReqLogger: true`
  - `level` from config
  - `redact` for the authorization and cookie headers (SEC-LOG-001)
  - logs written to the stream provided under the `LOG_DESTINATION` token (created in T020; default `process.stdout`), so T020 can capture them
  - Nest's logger replaced with Pino in `main.ts`
- [x] T026 [US2] Implement `apps/api/src/database/prisma.service.ts` and `apps/api/src/database/database.module.ts`: a PrismaClient using `@prisma/adapter-pg` with a pg pool and `connectionTimeoutMillis: 2000` (research R4), connected on module init and disconnected on shutdown. Startup must not fail if the DB is down, because liveness must still answer.
- [x] T027 [US2] Implement `apps/api/src/health/health.controller.ts` and `apps/api/src/health/health.module.ts`:
  - `GET /health/live` returns data-model.md `LivenessResponse.status` = `up` and never injects `PrismaService` (AC-01.23)
  - `GET /health/ready` returns data-model.md `ReadinessResponse.status`, `ReadinessResponse.checks` and `ReadinessResponse.checks.database.status`, using the tagged `` $queryRaw`SELECT 1` `` (SEC-DB-001) raced against a 3 s timeout. It returns 503 when not ready, with `ReadinessResponse.checks.database.error` set to `timeout` or `unreachable` and no driver text.
  - Response types come from `@stagepass/contracts` `components['schemas']` (FR-012).
- [x] T028 [US2] Wire `DatabaseModule` and `HealthModule` into `apps/api/src/app.module.ts` (`ConfigModule` and `LoggingModule` were wired in T024–T025; `enableShutdownHooks()` is in `main.ts` since T010), and make T019 and T020 pass.
- [x] T029 [P] [US2] Implement the web placeholder in `apps/web/app/page.tsx`: a heading "StagePass" and the text "Coming soon.", styled minimally with Tailwind. Make T021's AC-01.9 test pass.

**Checkpoint**: AC-01.5 to AC-01.9 and AC-01.17 and AC-01.23 are green, and quickstart steps 3 and 4 work by hand.

---

## Phase 5: User Story 3 — Quality gates block bad changes (Priority: P1)

**Goal**: Five separately reported CI gates on every PR and push to `main`, each proven to fail on a matching violation.

**Independent Test**: The gate repository checks pass locally. On GitHub, one throwaway PR per gate fails that gate (and any gate listed with it in `verification.md`) and can't be merged.

### Tests for User Story 3

- [x] T030 [P] [US3] Create the fixtures in `tests/repo/fixtures/`, one deliberate violation each:
  - `lint/violation.ts` (e.g. `no-console` and `@typescript-eslint/no-floating-promises`)
  - `format/unformatted.ts`
  - `types/tsconfig.json` and `types/type-error.ts`
  - `failing-test/failing.spec.ts` with its own `jest.config.cjs`
  - `contract/drifted-openapi.yaml`: a copy of the contract where `ReadinessResponse` lacks a property the API returns, with `additionalProperties: false`

  Confirm the real `pnpm lint`, `pnpm format:check`, `pnpm typecheck` and `pnpm test` still ignore this folder.

- [x] T031 [US3] Write `tests/repo/gates.check.ts`:
  - `AC-01.11`: ESLint with `--no-ignore` on the lint fixture exits non-zero, and the output names the file and rule
  - `AC-01.12`: `prettier --check --ignore-path=` on the format fixture exits non-zero and names the file
  - `AC-01.13`: `tsc --noEmit -p fixtures/types` exits non-zero
  - `AC-01.14`: Jest with the failing-test fixture config exits non-zero
- [x] T032 [US3] Write `tests/repo/contract.check.ts`: start Testcontainers Postgres and the built API on a free port, then:
  - `AC-01.15`: `scripts/contract-check.mjs` with the drifted fixture contract exits non-zero and reports the mismatch
  - a control test: the same script with `packages/contracts/openapi.yaml` exits 0
- [x] T033 [P] [US3] Write `tests/repo/workflow.check.ts` (`AC-01.10`). Parse `.github/workflows/ci.yml` and assert:
  - the triggers `pull_request` and `push.branches: [main]`, with no `paths` or `paths-ignore` anywhere (FR-014)
  - exactly the jobs `lint`, `format`, `typecheck`, `test` and `contract` (FR-015)
  - each job runs `pnpm install --frozen-lockfile` and its root command

  Add a YAML parser devDependency to `tests/repo` (e.g. `yaml`).

### Implementation for User Story 3

- [x] T034 [US3] Implement `scripts/contract-check.mjs` and the root script `contract:check` (research R6, ADR 0001). It runs the Schemathesis 4 Docker image with `--network host` against `--url` (default `http://localhost:3000`), with the contract path as an argument (default `packages/contracts/openapi.yaml`), the four checks from ADR 0001, and `not_a_server_error` excluded. Exit code and output pass through. It prints a clear message if Docker isn't available. Make T032 pass.
- [x] T035 [US3] Create `.github/workflows/ci.yml` (research R11):
  - triggers `pull_request` and `push` to `main`, with no path filters
  - `concurrency` per ref
  - five jobs `lint`, `format`, `typecheck`, `test`, `contract`; each does checkout → `pnpm/action-setup` → `actions/setup-node` with Node 26 and the pnpm cache → `actions/cache` for `.turbo` → `pnpm install --frozen-lockfile` → its command
  - `test` runs `pnpm test` (Docker is available on `ubuntu-latest`)
  - `contract` starts a `postgres:18-alpine` service, sets `DATABASE_URL`, `API_PORT` and `LOG_LEVEL` as job-level `env` pointing at that service (no `.env` file in CI), runs `pnpm build`, starts the API in the background, waits for `/health/live`, then runs `pnpm contract:check`

  Make T033 pass.

- [x] T036 [US3] Create `specs/001-monorepo-foundation/verification.md` with sections to fill in by hand (FR-022): a clean PR showing five green checks (AC-01.10, FR-015); one throwaway PR per gate showing that gate red (plus any gate that also catches the break, listed per row) and the merge blocked (AC-01.16); the branch-protection settings on `main` (five required checks, linear history); CodeRabbit installed on the repository and its review of this PR (constitution Definition of Done); and the measured times for SC-001 and SC-003 (filled by T044). Leave link placeholders. The owner fills them after pushing.

**Checkpoint**: AC-01.10 to AC-01.15 are green locally. AC-01.16 waits for the owner's manual evidence after push.

---

## Phase 6: User Story 4 — Consistent style and files across editors and OSes (Priority: P2)

**Goal**: No line-ending or formatting noise, and every package uses the shared rules.

**Independent Test**: `pnpm test:repo -- files` passes, and a Windows edit-and-commit cycle produces LF files.

### Tests for User Story 4

- [x] T037 [US4] Write `tests/repo/files.check.ts`:
  - `AC-01.18`: `.gitattributes` contains `* text=auto eol=lf`, and `git ls-files --eol` lists no `i/crlf` entry
  - `AC-01.19`: `prettier --check .` exits 0, and `.prettierignore` covers `node_modules`, `dist`, `.next`, `.turbo`, `coverage`, `pnpm-lock.yaml`, `CHANGELOG.md`, `generated`, `tests/repo/fixtures`, `.specify` and `.claude`
  - `AC-01.20`: `eslint --print-config apps/api/src/main.ts` includes `@typescript-eslint/no-floating-promises` and `simple-import-sort/imports`; `eslint --print-config apps/web/app/page.tsx` includes those rules plus `@next/next/no-html-link-for-pages`, `react-hooks/rules-of-hooks` and `react/no-danger`
  - `FR-006`: `git check-ignore` matches `.env` and `apps/api/.env`; no real `.env` file is tracked (`git ls-files`); the user, password, port and database name in `apps/api/.env.example`'s `DATABASE_URL` equal the `POSTGRES_*` values in the root `.env.example` (data-model.md cross-file rule)

### Implementation for User Story 4

- [x] T038 [P] [US4] Create `.vscode/extensions.json`, which recommends `dbaeumer.vscode-eslint` and `esbenp.prettier-vscode` (coding standards §7). Fix any gap T037 finds in the configs from T004–T006 and T013.

**Checkpoint**: AC-01.18 to AC-01.20 are green.

---

## Phase 7: User Story 5 — Repository templates guide every change (Priority: P3)

**Goal**: Issue and PR templates ask for what the SDD workflow needs.

**Independent Test**: `pnpm test:repo -- templates` passes, and the forms show up on GitHub.

### Tests for User Story 5

- [x] T039 [US5] Write `tests/repo/templates.check.ts`:
  - `AC-01.21`: parse `.github/ISSUE_TEMPLATE/user-story.yml` and assert required fields for the story ("As a … I want … so that …"), acceptance criteria (with `AC-NN.M` guidance) and the spec link
  - `AC-01.22`: `.github/pull_request_template.md` contains a spec-link section, an AC-codes section, and every Definition of Done item from `.specify/memory/constitution.md`, read from that file at test time so the two can't drift

### Implementation for User Story 5

- [x] T040 [P] [US5] Create `.github/ISSUE_TEMPLATE/user-story.yml`, `.github/ISSUE_TEMPLATE/bug.yml` and `.github/ISSUE_TEMPLATE/config.yml` (blank issues disabled), per research R13.
- [x] T041 [P] [US5] Create `.github/pull_request_template.md` with a spec link, AC codes covered, and the constitution's Definition of Done as a checklist.

**Checkpoint**: AC-01.21 and AC-01.22 are green.

---

## Phase 8: Polish & Cross-Cutting Concerns

- [x] T042 Update `README.md` (FR-020):
  - prerequisites (Node 26, pnpm 12 via `npm install -g pnpm@12`, since Node 26 no longer bundles Corepack; Docker)
  - install, `infra:up`/`infra:down`, start API and web, `test`, `lint`, `format:check`, `typecheck`, `contract:check`
  - which environment file holds which settings (root `.env` for Compose, `apps/api/.env` for the API), and copying both examples
  - how to change the database port: `POSTGRES_PORT` in the root `.env` and the port in `DATABASE_URL` in `apps/api/.env`
  - the engine-mismatch error from T018
  - links to the constitution, coding standards and ADRs
- [x] T043 From the repository root (`package.json`), run the full local gate set: `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test` (includes all repository checks) and `pnpm contract:check`, with the API running. All must pass. Confirm every AC code from AC-01.1 to AC-01.23, except AC-01.16, appears in at least one passing test name, by grepping the test files and the Jest output.
- [ ] T044 Walk through [quickstart.md](quickstart.md) steps 1–5 and 7 on a clean clone, and fix any step that doesn't match. Time the clone-to-green path against SC-001 (under 15 minutes). Time a cold `pnpm build --force` and a cached `pnpm build`, and check the cached run takes under 25% of the cold one (SC-003). On Windows, commit a file with CRLF endings in a scratch clone and confirm `git ls-files --eol` shows `i/lf` (AC-01.18 scenario). Record all results in `specs/001-monorepo-foundation/verification.md`.
- [ ] T045 Before review: the owner installs CodeRabbit on the repository and confirms `chore/release-please` is merged. After the owner pushes and opens the PR: check that SC-002 (pipeline under 10 minutes) and AC-01.16 are met, and fill in the evidence links in `specs/001-monorepo-foundation/verification.md` (FR-022). This is the owner's action; Claude prepares the throwaway-PR branches only if asked.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies. T008 depends on T001–T007.
- **Foundational (Phase 2)**: depends on Setup and blocks all stories. T009 comes before T010 (the API depends on the contracts). T011 and T012 depend on T010. T015 comes last.
- **US1 (Phase 3)**: after Foundational.
- **US2 (Phase 4)**: after Foundational. It doesn't depend on US1's code; its repository checks only need the `tests/repo` scaffold (T014).
- **US3 (Phase 5)**:
  - T030, T031 and T033 can start after Foundational
  - T032 and T034 need a running API with a health endpoint, so they come after US2's T028
  - T035's `contract` job also needs T034
- **US4 (Phase 6)**: after Foundational. T037's AC-01.20 web assertions need T013.
- **US5 (Phase 7)**: independent; can start after Foundational.
- **Polish (Phase 8)**: after all stories.

### Within each story

- Tests come before implementation. US2's integration tests (T019, T020) must fail first.
- Config (T024) → logging (T025) → database (T026) → health (T027) → wiring (T028).

### Parallel Opportunities

- Setup: T002–T006 in parallel after T001.
- Foundational: T013 (web) and T014 (repo-checks) in parallel with T010–T012.
- US2: T019, T020, T021, T022 and T023 in parallel; T029 in parallel with T024–T028.
- US3: T030 and T033 in parallel.
- US5: T040 and T041 in parallel.
- US1, US4 and US5 can run in parallel with US2 once Foundational is done.

---

## Parallel Example: User Story 2

```text
Task: "T019 Write apps/api/test/health.int-spec.ts (AC-01.6, AC-01.7, AC-01.17, AC-01.23)"
Task: "T020 Write apps/api/test/correlation-id.int-spec.ts (AC-01.8)"
Task: "T021 Write tests/repo/compose.check.ts and tests/repo/web-smoke.check.ts (AC-01.5, AC-01.9)"
Task: "T022 Create compose.yaml and the two .env.example files"
Task: "T023 Write apps/api/src/config/env.schema.spec.ts (FR-007)"
```

---

## Implementation Strategy

### MVP first

1. Phase 1 Setup, then Phase 2 Foundational.
2. Phase 3 (US1): the workspace builds, tests and caches. **Stop and review.**
3. Phase 4 (US2): a running, healthy API. This is the first demonstrable milestone.

### Incremental delivery

1. Setup + Foundational → US1 → US2 → US3 (the gates protect everything built so far) → US4 → US5 → Polish.
2. Stop for review after each task or small group (CLAUDE.md pace rule). Commit only when asked, with Conventional Commits that cite AC codes, e.g. `feat(api): add readiness check (AC-01.6, AC-01.7)`.

---

## Notes

- AC coverage, with every AC in at least one test task:

  | AC                                   | Task                                         |
  | ------------------------------------ | -------------------------------------------- |
  | AC-01.1 to AC-01.4                   | T016                                         |
  | AC-01.5, AC-01.9                     | T021                                         |
  | AC-01.6, AC-01.7, AC-01.17, AC-01.23 | T019                                         |
  | AC-01.8                              | T020, T025                                   |
  | AC-01.10                             | T033 (plus manual evidence in T036 and T045) |
  | AC-01.11 to AC-01.14                 | T031                                         |
  | AC-01.15                             | T032                                         |
  | AC-01.16                             | manual, T036 and T045 (FR-022)               |
  | AC-01.18 to AC-01.20                 | T037                                         |
  | AC-01.21, AC-01.22                   | T039                                         |

- data-model.md constrained fields cited:
  - `LivenessResponse.status`: T019, T027
  - `ReadinessResponse.status`, `.checks`, `.checks.database.status`, `.checks.database.error`: T019, T027
  - `Correlation ID.Source`: T020, T025
  - `API configuration.DATABASE_URL`, `.API_PORT`, `.LOG_LEVEL`, `.NODE_ENV`: T024
  - `Local infrastructure configuration.POSTGRES_USER`, `.POSTGRES_PASSWORD`, `.POSTGRES_DB`, `.POSTGRES_PORT`: T022 (cross-file rule also checked by T037)
- [P] means different files and no dependency on an incomplete task.
- T017 was removed after `/speckit-analyze` (a runtime test can't check a type-only export). IDs are not renumbered, so the gap is intentional.
- `API configuration.*` fields are also cited by T022, which writes their example values.

---

## Phase 9: Convergence

- [x] T046 Record in research R6 (and R11) that `scripts/contract-check.mjs` uses `--network host` only on Linux and targets `host.docker.internal` on Docker Desktop (Windows, macOS), or remove that behaviour, per plan: contract check tool / ADR 0001 (unrequested)
