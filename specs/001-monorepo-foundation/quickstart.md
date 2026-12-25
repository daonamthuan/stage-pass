# Quickstart: Validate the Monorepo Foundation

**Feature**: [spec.md](spec.md) · **Plan**: [plan.md](plan.md) · **Contract**: [contracts/openapi.yaml](contracts/openapi.yaml)

Use this guide to check, by hand, that the feature works end to end. The automated tests named with AC codes are the real proof; this is the path a reviewer follows on a fresh clone.

## Prerequisites

- Git
- Node.js 26 LTS and pnpm 12 (`npm install -g pnpm@12`; Node 26 no longer bundles Corepack)
- Docker with Compose v2, running

## 1. Install and build (AC-01.1, AC-01.2)

```powershell
git clone <repo-url> stage-pass; cd stage-pass
pnpm install --frozen-lockfile
pnpm build
```

Expected: install finishes with no errors and `git status` shows no change to `pnpm-lock.yaml`. Build reports success for `@stagepass/contracts`, `@stagepass/api` and `@stagepass/web`.

Version check: running `pnpm install` with another Node major (for example 22) stops with `ERR_PNPM_UNSUPPORTED_ENGINE`, naming the required version (`>=26 <27`).

## 2. Cache reuse (AC-01.4)

```powershell
pnpm build
```

Expected: every task is a cache hit (Turborepo prints `FULL TURBO`), and the run is much faster than step 1.

## 3. Local infrastructure and API (AC-01.5 to AC-01.8, AC-01.23)

```powershell
Copy-Item .env.example .env
Copy-Item apps/api/.env.example apps/api/.env
pnpm infra:up
pnpm --filter @stagepass/api run prisma migrate deploy
pnpm --filter @stagepass/api start
```

The root `.env` is read by Docker Compose; `apps/api/.env` is read by the API. The migrate step creates the database tables that registration needs (since TASK-007). Before the start, give `JWT_ACCESS_SECRET` in `apps/api/.env` a value, as the [README](../../README.md#get-started) shows (since TASK-008).

In a second terminal:

```powershell
curl.exe -i http://localhost:3000/health/live
curl.exe -i http://localhost:3000/health/ready
curl.exe -i -H "X-Correlation-Id: demo-123" http://localhost:3000/health/live
```

Expected:

- Liveness: `200` with `{"status":"up"}`.
- Readiness: `200` with `{"status":"ready","checks":{"database":{"status":"up"}}}`.
- The third call returns the header `X-Correlation-Id: demo-123`, and the API terminal shows one JSON log line with `"correlationId":"demo-123"`.
- Calls without the header get a generated UUID in `X-Correlation-Id`.

Then stop the database and call both checks again:

```powershell
docker compose stop postgres
curl.exe -i http://localhost:3000/health/ready
curl.exe -i http://localhost:3000/health/live
```

Expected: readiness answers `503` within 5 seconds with `"database":{"status":"down",…}`; liveness still answers `200`.

Missing config: stop the API, rename `apps/api/.env`, start it again. Expected: it exits and the error names `DATABASE_URL` and `JWT_ACCESS_SECRET`.

Port conflict: set `POSTGRES_PORT=55432` in the root `.env` and the same port in `DATABASE_URL` in `apps/api/.env`, then `pnpm infra:up` again.

## 4. Web placeholder (AC-01.9)

```powershell
pnpm --filter @stagepass/web start
```

Open http://localhost:3001. Expected: a page with "StagePass" and "Coming soon."

## 5. All gates locally (AC-01.10 to AC-01.15, AC-01.19, AC-01.20)

```powershell
pnpm lint
pnpm format:check
pnpm typecheck
pnpm test
pnpm contract:check
```

Expected: all pass. `pnpm test` runs the API unit and integration tests and then the repository checks, and the output names each package. `pnpm contract:check` needs the API running (step 3). It also registers accounts and does not remove them, so run it against a database you can throw away.

## 6. GitHub-only behaviour (AC-01.16, FR-015, FR-022)

1. Open a pull request with no violations. Expected: five separate checks (`lint`, `format`, `typecheck`, `test`, `contract`) and all pass.
2. Open one throwaway pull request per gate, each with one deliberate violation. Expected: only that gate fails, and the merge button is blocked.
3. Record the run and pull-request links in `specs/001-monorepo-foundation/verification.md`.

## 7. Templates (AC-01.21, AC-01.22)

On GitHub, open **New issue** → **User story**, and **New pull request**. Expected: the forms ask for the story, AC codes and the spec link; the PR template has the spec link, AC codes and the Definition of Done checklist.

## Clean up

```powershell
pnpm infra:down
```
