# Research: Monorepo Foundation

**Feature**: [spec.md](spec.md) · **Plan**: [plan.md](plan.md) · **Date**: 2026-12-08

Every tool below is already listed in [tech-stack §1.1](../tech-stack.md#11-confirmed) unless marked _supporting library_ (a package that only integrates a listed technology and adds no new capability). Exact patch versions are pinned in the lockfile when the workspace is created; the majors below are the plan's commitment.

## R1. Runtime and package-manager pinning (FR-004)

- **Decision**: Node.js **26 LTS**, pnpm **12**. Pin with `"packageManager": "pnpm@12.x.y"` and `"engines": { "node": ">=26 <27", "pnpm": ">=12 <13" }` in the root `package.json`, plus `engineStrict: true` in `pnpm-workspace.yaml`. pnpm 12 ignores `engine-strict` in `.npmrc` (tested 2026-12-08: it only warns), so there is no `.npmrc`. Add `.nvmrc` / `.node-version` containing `26`. TypeScript stays on **6.0**: typescript-eslint supports TypeScript only below 6.1, so TypeScript 7 waits for an update there.
- **Rationale**: Node 26 became the active LTS line in October 2026 and is supported the longest of the LTS lines (updated at implementation start, 2026-12-08; the first draft said Node 24, pnpm 10 and NestJS 11). `engine-strict` makes `pnpm install` stop with a message that names the required version (spec edge case), instead of installing a half-working workspace.
- **Observed (T018)**: on Node 22.22.2, `pnpm install --frozen-lockfile` exits 1 before touching the workspace, with:

  ```text
  Error: ERR_PNPM_UNSUPPORTED_ENGINE
    × Unsupported engine for <repo>: wanted: {"node":">=26 <27"} (current: {"node":"22.22.2","pnpm":"12.26.0"})
  ```

  The README quotes this message and says to switch to Node 26 (`nvm use 26`, or the version manager's equivalent).

- **Alternatives**: Volta (an extra tool, not listed); relying on `packageManager` alone (Corepack switches versions silently rather than failing, and doesn't check Node).

## R2. Workspace layout and task runner (FR-001–FR-003, AC-01.1–01.4)

- **Decision**: pnpm workspaces (`apps/*`, `packages/*`, `tests/*`) with Turborepo **2**. `turbo.json` defines `build`, `test`, `typecheck`, `lint` and `generate` tasks with explicit `inputs`/`outputs` so unchanged packages are cache hits (AC-01.4). `build` depends on `^generate` so contract types exist before any consumer compiles. `typecheck` and `test` depend on `^build` and their own `generate`, because `@stagepass/contracts` exports its types from `dist/` and the API's code imports its generated Prisma client (found in T035 by running the gates on a checkout with no generated files, as CI has). `pnpm lint` runs ESLint directly, so the CI `lint` job runs `pnpm generate` and the contracts build first.
- **Package names**: `@stagepass/api`, `@stagepass/web`, `@stagepass/contracts`, `@stagepass/repo-checks`.
- **Root scripts**: `build`, `test`, `typecheck`, `generate` run through `turbo run`. `lint`, `lint:fix`, `format`, `format:check` run ESLint and Prettier once at the root, as [coding standards §7](../../docs/coding-standards.md#other-phase-0-files) prescribes. `contract:check` runs the contract check (R6). `test` = `turbo run test && pnpm run test:repo` (see R8 for why repository checks run outside Turbo).
- **Rationale**: Matches tech-stack; one root ESLint/Prettier run keeps the shared config authoritative.
- **Alternatives**: Nx (not listed); per-package lint through Turbo (rejected: the coding standards prescribe one root `eslint .`).

## R3. API skeleton (FR-007–FR-009)

- **Decision**: NestJS **12** on the default Express adapter. Modules: `ConfigModule` (custom, Zod-validated), `LoggerModule` (nestjs-pino), `DatabaseModule` (`PrismaService`), `HealthModule` (liveness + readiness controllers).
- **Config validation (FR-007, SEC-INPUT-001)**: a Zod **4** schema parses `process.env` at bootstrap. On failure the process logs one structured error listing every missing/invalid variable by name and exits with code 1. No defaults for `DATABASE_URL`.
- **Alternatives**: `@nestjs/config` + Joi (Joi is not listed; Zod is).

## R4. Database access and readiness (FR-008, AC-01.6, AC-01.7, AC-01.23, SC-005)

- **Decision**: PostgreSQL **18** (Docker image `postgres:18-alpine`). Prisma **7** with the `@prisma/adapter-pg` driver adapter (_supporting library_). The Prisma schema has a datasource and generator but **no models** in this feature. Readiness runs the tagged query `` $queryRaw`SELECT 1` `` (SEC-DB-001) raced against a 3-second timeout; the pg pool uses `connectionTimeoutMillis: 2000`. A failure or timeout returns 503 within the 5-second budget of SC-005. Liveness never injects `PrismaService`, which guarantees it can't touch the database.
- **Rationale**: Prisma is the confirmed ORM and later features add models to the same schema. The 2 s / 3 s limits keep the worst case under 5 s.
- **Query timeout (review R015, CodeRabbit)**: the race only stops waiting; it does not cancel the `SELECT 1`. On a connection that stops answering without a reset, the query would keep its pool connection checked out, and ten such probes (pg's default pool size) would hold every connection, so all database work, not only readiness, would wait and fail. The pool therefore sets `query_timeout: 5000` (and states its size, `max: 10`, pg's default): such a query fails after 5 s, and because plain queries go through `pool.query`, the connection is released with the error and dropped from the pool. 5 s is above the 3 s readiness deadline, so a hung database still reports `timeout`. It is a client-side limit for every query; later features that need longer queries revisit it (for example with a per-query or server-side `statement_timeout`).
- **Time limit in Postgres (TASK-021)**: the client-side limit is not enough for a transaction. When a statement in it stalls, Prisma's `ROLLBACK` waits behind that statement, times out too, and `pg` drops it unsent. The connection goes back to the pool with its transaction open, and the next requests on it are answered as successes although nothing they write is ever committed. The pool therefore sets `transaction_timeout` to 4 s: Postgres ends the whole transaction and its connection before the client can drop the `ROLLBACK` (5 s after `BEGIN` at the earliest), as long as the clock of the database runs; a suspended virtual machine is not covered. 4 s is also above the 3 s readiness deadline. The limit counts for a single statement too, so no statement and no transaction may take longer than 4 s. `pg` takes `options` from `DATABASE_URL` instead of ours when the URL has them, so the URL must not have any. Rejected: `statement_timeout` with `idle_in_transaction_session_timeout`. They count for each statement, so two slow ones that wait in one transaction still lost later writes.
- **Time zone (TASK-036)**: `@prisma/adapter-pg` sends a `DateTime` as UTC without an offset, and drops the offset of a time it reads. Postgres takes such a time in the time zone of the connection. On a database set to `Asia/Ho_Chi_Minh`, the API stored the end of a session 7 hours too early. It read its own value back right, so only a comparison inside Postgres showed it. The pool therefore sets `timezone=UTC` in its `options`, which counts before a setting of the server, the database or the role. Another program that writes times must send their offset or do the same. Rejected: relying on the default of the Postgres image, because a hosted database can have another one.
- **Prisma client location (T012)**: generated into `apps/api/src/generated/prisma` (git-, Prettier- and ESLint-ignored via `**/generated/`). Prisma 7's `prisma-client` generator emits TypeScript source, so it must sit under `src` for `tsc` to compile it. `turbo.json` lists `src/generated/**` as a `generate` output so the cache restores it.
- **Alternatives**: `@nestjs/terminus` (an extra dependency for two simple checks — CLEAN-KISS); using `pg` directly (would mean two DB clients once models arrive).

## R5. Structured logging and correlation ID (FR-009, AC-01.8)

- **Decision**: Pino through `nestjs-pino` + `pino-http` (_supporting libraries_). `genReqId` returns the first `X-Correlation-Id` request header value unchanged when present (Clarification Q2), otherwise `crypto.randomUUID()`, and sets the `X-Correlation-Id` response header. The ID is logged under `correlationId` (`customAttributeKeys.reqId` together with `quietReqLogger: true`; without the latter, pino-http only nests it as `req.id`, verified in T025), so every log line in the request scope carries it, and pino-http writes exactly one completion line per request. `bufferLogs` holds back NestJS's start-up logs until Pino is ready, so they are JSON too. `redact` covers `req.headers.authorization` and `req.headers.cookie` (SEC-LOG-001).
- **Rationale**: Pino emits JSON, so a caller value containing quotes or other special characters is escaped inside its field and cannot forge a second log line (spec edge case). Line breaks never reach the API: Node's HTTP server rejects a header containing one with 400 (checked in T020).
- **Alternatives**: A hand-written middleware with AsyncLocalStorage (nestjs-pino already provides request-scoped loggers).

## R6. Contract check tool (FR-013, AC-01.15) — decision required by tech-stack §1.1

- **Decision**: **Schemathesis 4**, run from its official Docker image (`schemathesis/schemathesis`) against the running API, with these checks: `status_code_conformance`, `content_type_conformance`, `response_schema_conformance`, `response_headers_conformance`. `not_a_server_error` is excluded because the readiness check returns 503 by design. Response schemas set `additionalProperties: false` so an undocumented field fails the check (the AC-01.15 example). Recorded in [ADR 0001](../../docs/adr/0001-contract-check-with-schemathesis.md).
- **Reaching the API from the container (T034)**: `scripts/contract-check.mjs` pins the image (`schemathesis/schemathesis:4.35.3`, by tag and by the digest of its multi-arch index, so that a re-pushed tag cannot change what runs) and mounts only the contract file, read-only, so the container never sees `.env` files or other secrets. On Linux (CI) it runs with `--network host`, so `http://localhost:3000` reaches the API. Docker Desktop (Windows, macOS) runs containers in a VM where `--network host` does not reach the host, so there the script leaves out `--network host` and rewrites a `localhost` / `127.0.0.1` URL to `host.docker.internal`. Contributors on those systems run `pnpm contract:check` unchanged.
- **Rationale**: Schemathesis generates requests for every operation in the contract and checks every response by itself; Prism only validates traffic that some other test sends through its proxy, so an endpoint nobody calls would never be checked. The Docker image means CI needs no Python toolchain.
- **Alternatives**: Prism validation proxy (coverage depends on other tests' traffic); Dredd (unmaintained).

## R7. Contract-generated types (FR-011, FR-012)

- **Decision**: `openapi-typescript` **7** generates `packages/contracts/generated/openapi.d.ts` in the `generate` task. The package exports the generated `paths` and `components` types; the API types its health responses with `components['schemas'][…]`. `generated/` is git-ignored, Prettier-ignored and ESLint-ignored (coding standards §7).
- **Alternatives**: Committing generated files (diff noise, drift risk).

## R8. Test layout, including the new repository-check type (FR-017, FR-021, Clarifications Q3/Q4)

- **Decision**:
  - **Unit** — `apps/api/src/**/*.spec.ts`, Jest **30** with `ts-jest` (_supporting library_). E.g. config validation, `genReqId`.
  - **Integration** — `apps/api/test/**/*.int-spec.ts`, Jest + Supertest **7** + `@testcontainers/postgresql` (Testcontainers **12**). Covers AC-01.6, 01.7, 01.8, 01.17, 01.23. Each test file starts its own disposable container, so parallel CI runs can't interfere (spec edge case).
  - **Repository check** (new, added to [TS-TEST-002](../../docs/coding-standards.md#ts-test-002-four-test-types) by this feature, [ADR 0002](../../docs/adr/0002-repository-check-test-type.md)) — `tests/repo/**/*.check.ts` in `@stagepass/repo-checks`, Jest. These tests run real commands as child processes and assert on exit codes and output: gate commands against fixtures (AC-01.11–01.15), workspace commands (AC-01.1–01.4), the compose file (AC-01.5), the web smoke test (AC-01.9), the workflow file (AC-01.10), and file checks (AC-01.18–01.22).
- **Why repository checks run outside Turbo**: several of them run `turbo run …` themselves (AC-01.2, AC-01.4). Running them as a Turbo task would nest Turbo inside Turbo and poison the cache they assert on. Root `test` runs `turbo run test` first, then `pnpm run test:repo`, which is `turbo run build && pnpm --filter @stagepass/repo-checks check`. The package's script is named `check`, not `test`, so no `turbo run test` (the root one or the one AC-01.3 runs) can pick it up. The build step guarantees that the checks needing built output (web smoke, contract) find it; when nothing changed it comes from the cache.
- **Fixtures**: `tests/repo/fixtures/` holds one deliberate violation per gate (lint rule, unformatted file, type error, failing test, drifted contract). The real gates ignore that folder (`.prettierignore`, ESLint `ignores`, excluded from tsconfig `include` and from Jest roots); the checks point each tool at it explicitly with the `--no-ignore` / explicit-config option it needs.
- **No `<rootDir>` in `testMatch` (TASK-017)**: on Windows, a pattern with it finds no test in a worktree below a dot folder such as `.claude/`.
- **Turbo output in GitHub Actions**: Turbo groups its output differently there, so the AC-01.3 check sets `--log-order=stream --log-prefix=task` to get the package name in front of every line.
- **Servers run without a shell**: `startServer` in `tests/repo/support/server.ts` starts Node directly. With a shell in between, stopping it could end only the shell and leave the server running.
- **Web smoke test (AC-01.9)**: a repository check that runs `next start` for the built web app on a free port, requests `/`, and asserts status 200 and the placeholder text. `apps/web` gets no Jest setup in this feature.

## R9. Web skeleton (FR-010)

- **Decision**: Next.js **16** App Router, React **19**, Tailwind CSS **4**. One route, `/`, that renders a heading "StagePass" and the text "Coming soon." `apps/web/eslint.config.mjs` extends the root config as in coding standards §7.
- **Alternatives**: none; the stack is fixed and the UI is deliberately minimal (Principle IX).

## R10. Local infrastructure (FR-005, FR-006, AC-01.5)

- **Decision**: `compose.yaml` at the root with one service, `postgres`, with a `pg_isready` healthcheck over TCP (the temporary server that initializes a new volume answers on the Unix socket only, so a socket check can report ready too early), a named volume, and the port mapped from `${POSTGRES_PORT:-5432}`. `pnpm infra:up` = `docker compose up -d --wait`, `pnpm infra:down` = `docker compose down`. The AC-01.5 check uses its own compose project name and a free port, so it never touches a developer's running stack.
- **Environment files (Clarification Q6)**: one per process that reads configuration, each with a committed `.env.example` next to it:
  - root `.env`: read by Docker Compose automatically. Holds `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT`.
  - `apps/api/.env`: read by the API through `node --env-file-if-exists=.env dist/main.js`. `pnpm --filter` runs scripts inside the package folder, so the path is local. Variables already set in the environment win, so CI passes values without any file. Holds `DATABASE_URL`, `API_PORT`, `LOG_LEVEL`, `NODE_ENV`.
  - `apps/web`: no file yet (YAGNI). The web port is fixed at `3001` in the start script, because `${VAR}` expansion in package scripts doesn't work on Windows and Next.js reads `.env` too late to choose the port.
- **Prisma CLI**: verified in T012: Prisma 7.10 does not load `.env` on its own. Prisma commands that need the database run through the api script `pnpm --filter @stagepass/api prisma <command>`, which is `node --env-file-if-exists=.env` in front of the Prisma CLI, rather than adding `dotenv`, which isn't in the tech stack. `prisma.config.ts` sets `datasource.url` only when `DATABASE_URL` is present, because Prisma's `env()` helper throws when it is missing, and `prisma generate` must work in CI without it.
- **Risk**: the database settings are split across two files. The two examples must agree, a repository check enforces that (FR-006), and the README explains changing the port in both files (FR-020).

## R11. CI pipeline (FR-014–FR-017, AC-01.10–01.17)

- **Decision**: one GitHub Actions workflow, `.github/workflows/ci.yml`, triggered on `pull_request` and on `push` to `main`, with **no `paths` filters** (Clarification Q5). Five jobs, each a required status check: `lint`, `format`, `typecheck`, `test`, `contract`. Each job does checkout → `pnpm/action-setup` → `actions/setup-node` (pnpm cache) → `pnpm install --frozen-lockfile` → its command. Turborepo's local cache is persisted with `actions/cache` keyed on the commit, with a fallback to the branch, so docs-only runs are fast (SC-002).
  - `test` runs `pnpm test`; GitHub-hosted Ubuntu runners have Docker, so Testcontainers and the compose check work as-is.
  - `contract` starts a Postgres service container, sets the API variables as job-level `env` (no `.env` file in CI), builds and starts the API, waits for liveness, then runs `pnpm contract:check`, which uses the Schemathesis image with `--network host` on the Linux runner (R6 covers Docker Desktop).
- **Merge blocking (AC-01.16)**: branch protection on `main` requires the five checks and linear history. It is configured by the repository owner and evidenced manually in `verification.md` (FR-022).

## R12. Line endings and editor config (AC-01.18)

- **Decision**: `.gitattributes` `* text=auto eol=lf` (plus `*.png binary`-style lines for binaries), `.editorconfig` as in coding standards §7, `.vscode/extensions.json`. After adding `.gitattributes`, run `git add --renormalize .` once (spec edge case). The AC-01.18 check asserts that `git ls-files --eol` reports no `i/crlf` or `i/mixed` file.

## R13. Repository templates (FR-019)

- **Decision**: GitHub issue forms `.github/ISSUE_TEMPLATE/user-story.yml` (story, ACs with `AC-NN.M` codes, spec link) and `bug.yml`, `config.yml` (blank issues disabled), and `.github/pull_request_template.md` (spec link, AC codes covered, Definition of Done checklist copied from the constitution). AC-01.21/01.22 checks parse these files and assert that the required fields exist.

## Open items

None. Every `NEEDS CLARIFICATION` in the Technical Context is resolved above.
