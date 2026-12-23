# StagePass

Online ticketing platform for live events with reserved seating — fair, fast and trustworthy, even in the first minutes of a sold-out on-sale.

> Status: Phase 0 (foundation). The workspace, local infrastructure, API skeleton with health checks, and CI quality gates are in place. Users can register, log in and log out, and an admin can change their roles.

## Prerequisites

- **Node.js 26** (`.nvmrc` and `.node-version` say `26`; with nvm: `nvm install 26`, then `nvm use 26`)
- **pnpm 12**: `npm install -g pnpm@12` (Node 26 no longer bundles Corepack)
- **Docker** with Docker Compose, for the local database, the integration tests and the contract check

The install stops on the wrong Node major instead of half-installing. On Node 22 it prints:

```text
Error: ERR_PNPM_UNSUPPORTED_ENGINE
  × Unsupported engine for <repo>: wanted: {"node":">=26 <27"} (current: {"node":"22.22.2","pnpm":"12.26.0"})
```

Switch to Node 26 and run the install again.

## Get started

```powershell
pnpm install
Copy-Item .env.example .env
Copy-Item apps/api/.env.example apps/api/.env
```

In `apps/api/.env`, replace the `JWT_ACCESS_SECRET` placeholder with at least 32 random characters; the file has a command that generates them. To get an admin account, also set `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_PASSWORD` there. Then start the database, create its tables and build:

```powershell
pnpm infra:up
pnpm --filter @stagepass/api run prisma migrate deploy
pnpm build
```

Run the migrate step again whenever a pull brings a new migration.

Then start the apps, each in its own terminal:

```powershell
pnpm --filter @stagepass/api start
```

```powershell
pnpm --filter @stagepass/web start
```

- API: http://localhost:3000/health/live and http://localhost:3000/health/ready
- Web: http://localhost:3001

[quickstart.md](specs/001-monorepo-foundation/quickstart.md) walks through every step with the expected results.

### Register and log in

```powershell
$api = 'http://localhost:3000'
$account = @{ email = 'ana@example.com'; password = 'correct-horse-1' } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri "$api/auth/register" -ContentType 'application/json' -Body $account
$tokens = Invoke-RestMethod -Method Post -Uri "$api/auth/login" -ContentType 'application/json' -Body $account
Invoke-RestMethod -Uri "$api/users/me" -Headers @{ Authorization = "Bearer $($tokens.accessToken)" }
```

The access token works for 15 minutes. The [authentication quickstart](specs/002-user-auth/quickstart.md) shows how to renew it, log out and change roles.

## Environment files

| File                                  | Read by        | Holds                                                                                                                                                                                       |
| ------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.env` (copy of `.env.example`)       | Docker Compose | `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT`                                                                                                                        |
| `apps/api/.env` (copy of its example) | the API        | `DATABASE_URL`, `API_PORT`, `LOG_LEVEL`, `NODE_ENV`, `JWT_ACCESS_SECRET` (required, at least 32 characters), `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_PASSWORD` (optional, both or neither) |

Only the `.env.example` files are committed; never commit a real `.env`. Variables already set in the environment win over the file, so CI needs no `.env`. The API refuses to start and names each missing or invalid variable.

The API creates the initial admin when it starts, if no account has that email yet. It never changes an existing account, so a new `INITIAL_ADMIN_PASSWORD` does not reset the password.

**Port 5432 already in use?** Change it in both files: `POSTGRES_PORT` in `.env`, and the port inside `DATABASE_URL` in `apps/api/.env`. Then run `pnpm infra:up` again.

## Commands

All run from the repository root.

| Command                                             | Does                                                                                 |
| --------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `pnpm infra:up`                                     | start Postgres (Docker Compose) and wait until it is ready                           |
| `pnpm infra:down`                                   | stop it (the data volume is kept)                                                    |
| `pnpm build`                                        | build every package (cached: unchanged packages are not rebuilt)                     |
| `pnpm test`                                         | unit and integration tests, then the repository checks (needs Docker)                |
| `pnpm lint`                                         | ESLint with the coding-standards rules (run `pnpm build` first, for generated types) |
| `pnpm format:check`                                 | Prettier check (`pnpm format` fixes)                                                 |
| `pnpm typecheck`                                    | TypeScript, every package                                                            |
| `pnpm contract:check`                               | Schemathesis against a running API (default http://localhost:3000; needs Docker)     |
| `pnpm --filter @stagepass/api run prisma <command>` | Prisma CLI with `apps/api/.env` loaded                                               |

`pnpm contract:check` registers accounts, so point it at an API with a database you can throw away. When `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_PASSWORD` are set in the shell, it logs in as that admin to check the protected endpoints too, and then it also changes roles.

CI runs `lint`, `format`, `typecheck`, `test` and `contract` as five separate required checks on every pull request.

## Documentation

- [Constitution](.specify/memory/constitution.md) — principles, quality gates and governance
- [Mission](specs/mission.md) — vision, roles, NFRs, guiding principles
- [Tech stack](specs/tech-stack.md) — technology choices, mandatory patterns, conventions
- [Roadmap](specs/roadmap.md) — phases and architecture migration
- [Coding standards](docs/coding-standards.md) — naming, style, security and clean-code rules, plus the ESLint/Prettier setup
- [ADRs](docs/adr/) — architectural decisions

## How we work

The project follows Spec-Driven Development: every feature goes through `spec.md → plan.md → tasks.md → code + tests` under `specs/NNN-feature/`. See [CLAUDE.md](CLAUDE.md) for the workflow, Definition of Ready / Done and conventions.
