# StagePass — Tech Stack

> Part of the StagePass constitution. Changing any choice below requires an ADR (see [mission.md](mission.md#8-amending-the-constitution)).

## 1. Stack by area

The **Phase** column is the [roadmap](roadmap.md#2-phases) phase that first uses a choice. Principle V says a technology is adopted only in the phase that calls for it.

- **Confirmed (§1.1):** used from Phase 0–1 and ready to build with.
- **Planned (§1.2):** the intended direction. These count as listed for Principle V, but they are researched and confirmed before their phase starts:
  - The `plan.md` of the first feature that uses a planned choice confirms it: version, setup and any open option (e.g. which Kafka client library).
  - Then the row moves to §1.1.
  - Replacing a planned choice with a different technology is a change and needs an ADR.

### 1.1 Confirmed

| Area               | Choice                                                                                                                                                 | Phase        | Why                                                                                                                                                                                                                        |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Monorepo**       | pnpm workspaces + Turborepo                                                                                                                            | 0            | Fast installs, task caching, one repo for services, web app and shared contracts.                                                                                                                                          |
| **Backend**        | NestJS (modules, DI, guards, interceptors, pipes)                                                                                                      | 0            | Clear module boundaries for the modular monolith, which later become separate services.                                                                                                                                    |
| **Database / ORM** | PostgreSQL + Prisma; **one database per service** after the split (Phase 5)                                                                            | 0            | Strong transactional guarantees for seat booking; type-safe schema and migrations.                                                                                                                                         |
| **Frontend**       | Next.js App Router + Tailwind CSS                                                                                                                      | 0 (skeleton) | SSR/ISR for the event catalogue and utility-first styling. There is no component library; the few components the minimal UI needs are built in the app.                                                                    |
| **Contracts**      | OpenAPI (REST), Zod / JSON Schema, `openapi-typescript` for types; Prism **or** Schemathesis for the CI contract check (chosen in the Phase 0 CI plan) | 0            | Contract-first: one definition drives server types and CI checks, so implementation cannot drift from the spec.                                                                                                            |
| **Code quality**   | ESLint (flat config, typescript-eslint type-checked) + Prettier, per [coding standards](../docs/coding-standards.md#7-tooling)                         | 0            | Consistent style without review debates; type-aware rules catch async and state-machine bugs.                                                                                                                              |
| **Testing**        | Jest, Testcontainers, Supertest                                                                                                                        | 0            | **Jest** (NestJS's default runner) runs backend unit tests and API integration tests. Integration tests call the NestJS API over HTTP with **Supertest**, against real Postgres/Redis/Kafka started by **Testcontainers**. |
| **Logging**        | Pino (structured JSON logs)                                                                                                                            | 0            | Searchable logs that carry the correlation ID (NFR-04).                                                                                                                                                                    |
| **Local infra**    | Docker Compose, starting with Postgres                                                                                                                 | 0            | The whole system runs locally with one command. Each service in §1.2 is added to Compose in its phase.                                                                                                                     |
| **CI**             | GitHub Actions                                                                                                                                         | 0            | Lint, format check, typecheck, test and contract check on every PR.                                                                                                                                                        |

### 1.2 Planned — confirm before the phase starts

| Area                  | Choice                                                                | Phase | Why                                                                                                                         |
| --------------------- | --------------------------------------------------------------------- | ----- | --------------------------------------------------------------------------------------------------------------------------- |
| **Cache / locks**     | Redis via ioredis                                                     | 2     | Cache, distributed locks, rate limits, idempotency and queues in a single fast store (see §2).                              |
| **Background jobs**   | BullMQ                                                                | 2     | Expire seat holds, send emails, retry with backoff.                                                                         |
| **Load testing**      | k6                                                                    | 2     | Benchmarks the locking strategies and verifies the NFRs under load.                                                         |
| **Message broker**    | Kafka (Redpanda locally)                                              | 4     | Durable, replayable event log for cross-service choreography. Redpanda is Kafka-compatible and light enough to run locally. |
| **Event contracts**   | AsyncAPI                                                              | 4     | Events are defined before they are implemented, like REST endpoints in OpenAPI.                                             |
| **Email (dev)**       | Mailpit                                                               | 4     | Catches outgoing emails locally and in staging. Production uses a transactional email provider, chosen through an ADR.      |
| **Frontend data**     | TanStack Query; Orval generates the API client and hooks from OpenAPI | 3     | Server-state caching; the client cannot drift from the contract.                                                            |
| **Realtime**          | Socket.IO gateway in NestJS + Redis adapter                           | 3     | Live seat-map updates; the Redis adapter lets WebSockets scale across instances.                                            |
| **E2E testing**       | Playwright                                                            | 3     | End-to-end tests: a real browser drives the frontend and the API together (e.g. two browsers competing for one seat).       |
| **Tracing**           | OpenTelemetry → Jaeger                                                | 7     | Follow one request across services (NFR-04).                                                                                |
| **Metrics**           | Prometheus + Grafana                                                  | 7     | Find bottlenecks under load (NFR-02); dashboards and alerts.                                                                |
| **Kubernetes**        | Helm charts, validated locally on kind                                | 8     | Ready-made path to a managed K8s cluster when traffic outgrows a single host.                                               |
| **Hosting (initial)** | One VM (VPS/EC2) running Docker Compose, provisioned with Terraform   | 8     | Low fixed cost and reproducible infrastructure while traffic is small.                                                      |
| **CD**                | GitHub Actions, images pushed to GHCR                                 | 8     | Build and deploy on merge (staging) or tag (prod).                                                                          |

### Cost policy

- **Self-hosted first.** Postgres, Redis and Kafka run as containers on our own hosts. This keeps the fixed cost low at launch.
- **Managed services** (e.g. AWS RDS, AWS MSK, a managed Kubernetes cluster) are adopted through an ADR when a measured trigger is reached, e.g.:
  - the load targets in [mission.md](mission.md#5-success-criteria) can't be met on a single host, or
  - backups, failover and upgrades take more operational effort than the managed service costs.

## 2. What Redis is used for

Applies from Phase 2, when Redis is adopted. The realtime fan-out applies from Phase 3.

| Use                       | Technique                                                                                  |
| ------------------------- | ------------------------------------------------------------------------------------------ |
| Event and catalogue reads | Cache-aside with explicit invalidation on writes; protection against cache stampede.       |
| Seat hold                 | `SET key value NX PX <ttl>` for each seat; multi-seat holds made atomic with a Lua script. |
| Rate limiting             | Per-user / per-IP counters at the gateway.                                                 |
| Idempotency               | `Idempotency-Key` header → stored response; replays return the same result.                |
| Virtual waiting room      | Sorted set ordered by arrival time; users are admitted in batches.                         |
| Realtime fan-out          | Socket.IO Redis adapter (pub/sub).                                                         |
| Job queues                | BullMQ.                                                                                    |

## 3. Mandatory architecture patterns

Each pattern is mandatory from the phase that introduces it in the [roadmap](roadmap.md#2-phases):

- the order state machine: Phase 1
- the outbox, idempotent consumers, dead-letter topic and correlation ID across Kafka: Phase 4
- the saga: Phase 6

| Pattern                       | Rule                                                                                                                                                                      |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Transactional outbox**      | A state change and its event are written in the same DB transaction (`outbox` table). A relay publishes outbox rows to Kafka. Never write to the DB and Kafka separately. |
| **Choreography saga**         | `OrderCreated` → `PaymentSucceeded` / `PaymentFailed` → confirm tickets **or** release seats (compensation). There is no central orchestrator.                            |
| **Idempotent consumer**       | Every consumer records handled event IDs in `processed_events` and skips duplicates.                                                                                      |
| **Dead-letter topic + retry** | Failed messages are retried with exponential backoff, then moved to a dead-letter topic for inspection or replay.                                                         |
| **Correlation ID**            | Created at the gateway (or taken from `X-Correlation-Id`), then propagated through HTTP headers, Kafka headers, logs and traces.                                          |
| **Order state machine**       | `pending → held → paid → confirmed`, with terminal `expired` / `cancelled` (see [mission.md](mission.md#order-lifecycle)). Transitions are explicit and tested.           |

Data models are **not** fixed here. The phase design (`docs/design/phase-N.md`) sets the shared entities, their relations and their state machines. Each feature's `plan.md` designs the tables, columns and indexes it needs within that.

## 4. Engineering conventions

### Git and GitHub

- **Branches:** always `feature/NNN`, where `NNN` is the number of the task in [docs/tasks.md](../docs/tasks.md). For example, `TASK-007` ↔ `feature/007`.
- **Commits:** [Conventional Commits](https://www.conventionalcommits.org/), e.g. `feat(booking): hold seats with Redis lock (AC-07.2)`.
- **`main` is protected:** changes go in through a PR only, and the five CI checks (`lint`, `format`, `typecheck`, `test`, `contract`) are required.
- **Tasks:** [docs/tasks.md](../docs/tasks.md) is the only list of tasks. A bug on `main` waits as a GitHub issue with the label `bug` until its fix starts, unless it could be a security hole, which is reported to the owner only.
- **Releases:** release-please tags `v0.x.0` at the end of each phase and `v1.0.0` at the final release. `CHANGELOG.md` is generated from the commits.

### Environments

| Environment | Runs on              | Deployed when           |
| ----------- | -------------------- | ----------------------- |
| `local`     | Docker Compose       | Developer runs it       |
| `staging`   | VPS (Docker Compose) | Every merge to `main`   |
| `prod`      | VPS (Docker Compose) | A release tag is pushed |

### Secrets and configuration

- Commit only `.env.example`, with placeholder values.
- Real secrets live in GitHub Secrets (CI) and on the host (VPS). They are never committed.
