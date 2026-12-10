# Data Model: Monorepo Foundation

**Feature**: [spec.md](spec.md) · **Plan**: [plan.md](plan.md)

This feature stores **no data**. The Prisma schema gets a datasource and a generator but no models; the first tables arrive with authentication (`002`). The entities below are transient: response bodies, a request-scoped value, and validated configuration.

## LivenessResponse

Body of `GET /health/live` (contract: `LivenessResponse`).

| Field    | Type   | Rules                                                                                    |
| -------- | ------ | ---------------------------------------------------------------------------------------- |
| `status` | `"up"` | Always `"up"` when the process answers. No other fields (`additionalProperties: false`). |

Never depends on the database (AC-01.23).

## ReadinessResponse

Body of `GET /health/ready` (contract: `ReadinessResponse`).

| Field                    | Type                       | Rules                                                                                                                                             |
| ------------------------ | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `status`                 | `"ready"` \| `"not_ready"` | `"ready"` only when every dependency is `"up"`.                                                                                                   |
| `checks`                 | object                     | One entry per dependency. In this feature only `database`.                                                                                        |
| `checks.database.status` | `"up"` \| `"down"`         | Result of the `SELECT 1` probe within the timeout (research R4).                                                                                  |
| `checks.database.error`  | string, optional           | Present only when `down`. A short, fixed description (`"unreachable"` or `"timeout"`); never a connection string or driver message (SEC-LOG-001). |

**HTTP status mapping**: `ready` → 200, `not_ready` → 503 (AC-01.6, AC-01.7). No other fields anywhere (`additionalProperties: false`).

## Correlation ID

| Aspect           | Rule                                                                                                                                                                                               |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Source           | First value of the `X-Correlation-Id` request header, used unchanged (Clarification Q2); otherwise a new UUID v4. An empty header counts as absent (the contract requires at least one character). |
| Scope            | One HTTP request.                                                                                                                                                                                  |
| Where it appears | `X-Correlation-Id` response header; `correlationId` field on every log line written while handling the request.                                                                                    |
| Contract         | Declared as a response header on every operation, so the contract check verifies it.                                                                                                               |

## API configuration (validated at start-up)

Read from `apps/api/.env` (example: `apps/api/.env.example`) or from variables already set in the environment, then parsed by a Zod schema (research R3, R10). Start-up fails, naming each bad variable, if any rule is broken (FR-007).

| Variable       | Type    | Rule                                                                                                                                | Example in `apps/api/.env.example`                          |
| -------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `DATABASE_URL` | string  | required; must be a `postgresql://` URL with a host (the `postgres://` alias is rejected, so there is one spelling)                 | `postgresql://stagepass:change-me@localhost:5432/stagepass` |
| `API_PORT`     | integer | 1–65535; default `3000`                                                                                                             | `3000`                                                      |
| `LOG_LEVEL`    | enum    | `fatal`, `error`, `warn`, `info`, `debug`, `trace`; default `info`. The per-request log line (AC-01.8) needs `info` or more verbose | `info`                                                      |
| `NODE_ENV`     | enum    | `development`, `test`, `production`; default `development`                                                                          | `development`                                               |

## Local infrastructure configuration

Read by Docker Compose from the root `.env` (example: root `.env.example`). Not read by the API.

| Variable            | Rule                       | Example in root `.env.example` |
| ------------------- | -------------------------- | ------------------------------ |
| `POSTGRES_USER`     | required                   | `stagepass`                    |
| `POSTGRES_PASSWORD` | required; placeholder only | `change-me`                    |
| `POSTGRES_DB`       | required                   | `stagepass`                    |
| `POSTGRES_PORT`     | host port, default `5432`  | `5432`                         |

**Cross-file rule (FR-006)**: the user, password, port and database name inside `API configuration.DATABASE_URL` must equal `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_PORT` and `POSTGRES_DB` in the root file.

The web app has no configuration in this feature; it listens on port `3001`.

## State transitions

None in this feature.
