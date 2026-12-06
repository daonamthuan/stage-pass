# StagePass — Tech Stack

> Part of the StagePass constitution. Changing any choice below requires an ADR (see [mission.md](mission.md#8-amending-the-constitution)).

## 1. Stack by area

| Area | Choice | Why |
| --- | --- | --- |
| **Monorepo** | pnpm workspaces + Turborepo | Fast installs, task caching, one repo for services, web app and shared contracts. |
| **Backend** | NestJS (modules, DI, guards, interceptors, pipes) | Clear module boundaries for the modular monolith, which later become separate services. |
| **Database / ORM** | PostgreSQL + Prisma; **one database per service** after the split | Strong transactional guarantees for seat booking; type-safe schema and migrations. |
| **Cache / locks** | Redis via ioredis | Cache, distributed locks, rate limits, idempotency and queues in a single fast store (see §2). |
| **Background jobs** | BullMQ | Expire seat holds, send emails, retry with backoff. |
| **Message broker** | Kafka (Redpanda locally) | Durable, replayable event log for cross-service choreography. Redpanda is Kafka-compatible and light enough to run locally. |
| **Frontend** | Next.js App Router + TanStack Query + shadcn/ui | SSR/ISR for the event catalogue, server-state caching, ready-made accessible components. |
| **Realtime** | Socket.IO gateway in NestJS + Redis adapter | Live seat-map updates; the Redis adapter lets WebSockets scale across instances. |
| **Contracts** | OpenAPI (REST), AsyncAPI (events), Zod / JSON Schema; `openapi-typescript` for types, Orval for the frontend client; Prism or Schemathesis for contract testing | Contract-first: one definition drives server types, client code and CI checks, so implementation cannot drift from the spec. |
| **Testing** | Jest, Testcontainers, Supertest, k6 | Unit, integration against real Postgres/Redis/Kafka, HTTP e2e, and load tests that verify the NFRs. |
| **Observability** | Pino (structured logs), OpenTelemetry → Jaeger (traces), Prometheus + Grafana (metrics, dashboards) | Follow one request across services (NFR-04) and find bottlenecks under load (NFR-02). |
| **Local infra** | Docker Compose: Postgres, Redis, Redpanda, Mailpit, Jaeger, Prometheus, Grafana | The whole system runs locally with one command. |
| **CI/CD** | GitHub Actions, images pushed to GHCR | Lint, typecheck, test and contract check on every PR; build and deploy on merge or tag. |
| **Kubernetes** | Helm charts, validated locally on kind | Ready-made path to a managed K8s cluster when traffic outgrows a single host. |
| **Hosting (initial)** | One VM (VPS/EC2) running Docker Compose, provisioned with Terraform | Low fixed cost and reproducible infrastructure while traffic is small. |
| **Email (dev)** | Mailpit | Catches outgoing emails locally and in staging. Production uses a transactional email provider, chosen through an ADR. |

### Cost policy

- **Self-hosted first.** Postgres, Redis and Kafka run as containers on our own hosts. This keeps the fixed cost low at launch.
- **Managed services** (e.g. AWS RDS, AWS MSK, a managed Kubernetes cluster) are adopted through an ADR when a measured trigger is reached, e.g.:
  - the load targets in [mission.md](mission.md#5-success-criteria) can't be met on a single host, or
  - backups, failover and upgrades take more operational effort than the managed service costs.

## 2. What Redis is used for

| Use | Technique |
| --- | --- |
| Event and catalogue reads | Cache-aside with explicit invalidation on writes; protection against cache stampede. |
| Seat hold | `SET key value NX PX <ttl>` for each seat; multi-seat holds made atomic with a Lua script. |
| Rate limiting | Per-user / per-IP counters at the gateway. |
| Idempotency | `Idempotency-Key` header → stored response; replays return the same result. |
| Virtual waiting room | Sorted set ordered by arrival time; users are admitted in batches. |
| Realtime fan-out | Socket.IO Redis adapter (pub/sub). |
| Job queues | BullMQ. |

## 3. Mandatory architecture patterns

| Pattern | Rule |
| --- | --- |
| **Transactional outbox** | A state change and its event are written in the same DB transaction (`outbox` table). A relay publishes outbox rows to Kafka. Never write to the DB and Kafka separately. |
| **Choreography saga** | `OrderCreated` → `PaymentSucceeded` / `PaymentFailed` → confirm tickets **or** release seats (compensation). There is no central orchestrator. |
| **Idempotent consumer** | Every consumer records handled event IDs in `processed_events` and skips duplicates. |
| **Dead-letter topic + retry** | Failed messages are retried with exponential backoff, then moved to a dead-letter topic for inspection or replay. |
| **Correlation ID** | Created at the gateway (or taken from `X-Correlation-Id`), then propagated through HTTP headers, Kafka headers, logs and traces. |
| **Order state machine** | `pending → held → paid → confirmed`, with terminal `expired` / `cancelled` (see [mission.md](mission.md#order-lifecycle)). Transitions are explicit and tested. |

Data models (tables, columns, indexes) are **not** fixed here. Each feature's `plan.md` designs them.

## 4. Engineering conventions

### Git and GitHub
- **Branches:** `feature/NNN`, where `NNN` is the feature spec number. For example, `feature/007` ↔ `specs/007-seat-hold/`. Use `fix/NNN` for fixes against a spec and `chore/<short-name>` for work that isn't tied to a spec.
- **Commits:** [Conventional Commits](https://www.conventionalcommits.org/), e.g. `feat(booking): hold seats with Redis lock (AC-07.2)`.
- **`main` is protected:** changes go in through a PR only, with green CI required.
- **Board:** GitHub Projects Kanban, Backlog → Ready → In Progress → Review → Done.
- **Releases:** release-please tags `v0.x.0` at the end of each phase and `v1.0.0` at the final release. `CHANGELOG.md` is generated from the commits.

### Environments
| Environment | Runs on | Deployed when |
| --- | --- | --- |
| `local` | Docker Compose | Developer runs it |
| `staging` | VPS (Docker Compose) | Every merge to `main` |
| `prod` | VPS (Docker Compose) | A release tag is pushed |

### Secrets and configuration
- Commit only `.env.example`, with placeholder values.
- Real secrets live in GitHub Secrets (CI) and on the host (VPS). They are never committed.
