# StagePass — Roadmap

> Part of the StagePass constitution. This roadmap sets the high-level order of features and the architecture migration path.
> Details of each feature belong in `specs/NNN-feature/` (spec → plan → tasks). This file only says **what**, **in which phase**, and **how we know the phase is done**.

## 1. Architecture migration

StagePass is built in stages. Each stage is working and tested before the next one begins.

| Stage                       | Architecture                                                                       | Key change                                                                                    |
| --------------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| **A. Modular monolith**     | One NestJS app, one Postgres                                                       | Modules: auth, events, seats, booking. Double-selling is prevented with **DB locks**.         |
| **B. Monolith + Redis**     | NestJS + Postgres + Redis + BullMQ                                                 | Seat holds use a **Redis lock**; caching, rate limiting, idempotency; hold expiry via jobs.   |
| **C. Services + Kafka**     | api-gateway, event-service, booking-service, payment-service, notification-service | Services are split, each with its own DB. Events flow booking → Kafka through the **outbox**. |
| **D. Reliable saga**        | Same services                                                                      | Payment saga with compensation, dead-letter topic + retry, end-to-end correlation ID.         |
| **E. Realtime frontend**    | + Next.js web app, Socket.IO gateway with Redis adapter                            | Live seat map, checkout countdown, client generated from OpenAPI.                             |
| **F. Production-grade ops** | + waiting room, OpenTelemetry, Prometheus/Grafana, Helm on kind                    | Traffic shaping, full observability, K8s deployment.                                          |
| **G. Public release**       | VPS with Docker Compose (Terraform), CI/CD                                         | Public demo, `v1.0.0`.                                                                        |

### Target architecture (stage D onward)

```mermaid
flowchart LR
    web[Next.js web app] --> gw[api-gateway<br/>JWT auth · rate limit · routing]
    web <-. Socket.IO .-> gw
    gw --> ev[event-service]
    gw --> bk[booking-service]
    ev --- evdb[(Postgres: events)]
    ev --- redis[(Redis)]
    bk --- bkdb[(Postgres: booking + outbox)]
    bk --- redis
    bk -- outbox relay --> kafka{{Kafka}}
    kafka --> pay[payment-service<br/>simulated latency and failures]
    pay -- PaymentSucceeded / PaymentFailed --> kafka
    kafka --> bk
    kafka --> notif[notification-service]
    notif -- BullMQ --> mail[Mailpit]
```

## 2. Phases

Each phase after Phase 0 starts with a short design, `docs/design/phase-N.md`, that lists its stories; each story is one feature ([ADR 0006](../docs/adr/0006-one-story-per-feature.md)). Each phase ends with a demonstrable milestone and a release tag. A phase is done only when its milestone is met **and** every merged spec in it satisfies the Definition of Done.

### Phase 0 — Foundation · `v0.1.0`

- **Features:** monorepo skeleton (`apps/api`, `apps/web`, `packages/contracts`), Docker Compose infra, CI (lint, format check, typecheck, test, contract check), ESLint + Prettier configs, `.editorconfig` and `.gitattributes` as specified in [coding standards §7](../docs/coding-standards.md#7-tooling), GitHub Projects board, templates. Requirements: user stories with ACs, NFRs, C4 diagrams, initial ERD, `openapi.yaml` for the core APIs, first ADRs, test plan. **Feature: authentication** (register, login, JWT, roles).
- **Architecture:** Stage A begins.
- **Milestone:** CI is green, a user can log in, and every Phase 0 spec is merged.

### Phase 1 — Booking on a monolith · `v0.2.0`

- **Features:** events, seats, booking modules; seat hold with **pessimistic DB lock** (`SELECT … FOR UPDATE`) and an **optimistic-lock** variant; order state machine.
- **Architecture:** Stage A.
- **Milestone:** a test fires 100 parallel booking requests for one seat; exactly 1 succeeds.

### Phase 2 — Redis & benchmarks · `v0.3.0`

- **Features:** cache-aside for the event catalogue, **Redis seat hold** (`SET NX PX` + Lua), automatic release on hold expiry (BullMQ), rate limiting, idempotency keys. k6 benchmark comparing the 3 locking approaches. ADR on the chosen locking strategy.
- **Architecture:** Stage B.
- **Milestone:** the benchmark table is published, comparing DB lock, optimistic lock and Redis lock.

### Phase 3 — Service split & events · `v0.4.0`

- **Features:** `asyncapi.yaml`, saga diagram, split into services, outbox table and relay worker, idempotent consumers, notification email.
- **Optional (first to cut):** gRPC for internal gateway → service calls.
- **Architecture:** Stage C.
- **Milestone:** `OrderCreated` travels from booking-service to notification-service and an email arrives in Mailpit.

### Phase 4 — Payment saga · `v0.5.0`

- **Features:** payment-service with simulated latency and failure rate; `PaymentSucceeded` / `PaymentFailed` handling; compensation that releases seats; dead-letter topic with backoff retry; correlation ID across HTTP, Kafka and logs.
- **Architecture:** Stage D.
- **Milestone:** stop payment-service during traffic, start it again, and no order is lost (NFR-03).

### Phase 5 — Realtime frontend · `v0.6.0`

- **Features:** event list (SSR/ISR), real-time seat map, checkout with hold countdown. The API client is generated from OpenAPI (Orval). UI kept minimal.
- **Architecture:** Stage E.
- **Milestone:** a live demo of two browsers competing for the same seat; one wins, and the other sees it taken instantly.

### Phase 6 — Scale, observability & K8s · `v0.7.0`

- **Features:** virtual waiting room (Redis sorted set), OpenTelemetry tracing into Jaeger, Prometheus metrics and Grafana dashboards, k6 run at 5,000 virtual users, Helm charts on kind, runbook, a simulated incident with a written postmortem.
- **Architecture:** Stage F.
- **Milestone:** NFR-01 to NFR-04 are all verified with recorded evidence.

### Phase 7 — Release · `v1.0.0`

- **Features:** deploy to a VPS (Terraform + Docker Compose), staging/prod CI/CD pipelines.
- **Portfolio deliverables:**
  - README with architecture diagram, ADR index and benchmark table
  - demo video of about 2 minutes
  - public live demo link
  - blog post: _"3 ways to prevent double-selling tickets — and the numbers"_
- **Architecture:** Stage G.
- **Milestone:** the public demo link works and `v1.0.0` is tagged.

## 3. Scope-cut order

If a phase falls behind, **cut scope, never extend the timeline**. Drop items in this order:

1. gRPC (Phase 3, optional)
2. Virtual waiting room (Phase 6)
3. Kubernetes / Helm on kind (Phase 6)

The following are **never cut**: correctness (NFR-01), the outbox and idempotent consumers, AC tests, and the benchmark.

## 4. Outcomes checklist

When the roadmap is complete, the project must be able to show, with code and data, each of the following:

- [ ] DB lock vs. optimistic lock vs. Redis lock for preventing double-selling, backed by k6 numbers.
- [ ] Outbox + idempotent consumer: events are never lost and never processed twice.
- [ ] Saga with compensation when payment fails.
- [ ] Cache stampede protection and cache invalidation when data changes.
- [ ] Scaling WebSockets across instances with the Redis adapter.
- [ ] Load-test results before and after optimisation.
