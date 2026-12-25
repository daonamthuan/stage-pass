# StagePass — Roadmap

> Part of the StagePass constitution. This roadmap sets the high-level order of features and the architecture migration path.
> Details of each feature belong in `specs/NNN-feature/` (spec → plan → tasks). This file only says **what**, **in which phase**, and **how we know the phase is done**.

## 1. Architecture migration

The architecture grows with the phases. The **Architecture** line of each phase in §2 says what the system looks like when that phase is done. Nothing is added before its phase: no Kafka in Phase 2, and no second service in Phase 3.

### Target architecture (from Phase 6)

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

Phases 3 to 8 were reordered in [ADR 0007](../docs/adr/0007-web-app-before-the-service-split.md), which maps the old numbers to the new ones.

Each phase after Phase 0 starts with a short design, `docs/design/phase-N.md`, that lists its stories; each story is one feature ([ADR 0006](../docs/adr/0006-one-story-per-feature.md)). Each phase ends with a demonstrable milestone and a release tag. A phase is done only when its milestone is met **and** every merged spec in it satisfies the Definition of Done.

### Phase 0 — Foundation · `v0.1.0`

- **Features:** monorepo skeleton (`apps/api`, `apps/web`, `packages/contracts`), Docker Compose infra, CI (lint, format check, typecheck, test, contract check), ESLint + Prettier configs, `.editorconfig` and `.gitattributes` as specified in [coding standards §7](../docs/coding-standards.md#7-tooling), GitHub Projects board, templates. Requirements: user stories with ACs, NFRs, C4 diagrams, initial ERD, `openapi.yaml` for the core APIs, first ADRs, test plan. **Feature: authentication** (register, login, JWT, roles).
- **Architecture:** one NestJS application and one Postgres.
- **Milestone:** CI is green, a user can log in, and every Phase 0 spec is merged.

### Phase 1 — Booking on a monolith · `v0.2.0`

- **Features:** events, seats with prices, booking modules; selling by seat or by section, with seated and standing sections, and a layout for each event; seat hold with a **pessimistic DB lock** (`SELECT … FOR UPDATE`); order state machine up to `held` and `cancelled`.
- **Prepares for the split:** the 100-request test takes the address of the API and uses only its public endpoints, so Phase 5 can run it unchanged.
- **Architecture:** the same monolith, with modules for auth, events, seats, layouts and booking.
- **Milestone:** a test fires 100 parallel booking requests for one seat; exactly 1 succeeds.

### Phase 2 — Redis & benchmarks · `v0.3.0`

- **Features:** **optimistic-lock** variant, **Redis seat hold** (`SET NX PX` + Lua), automatic release on hold expiry (BullMQ), which adds the `expired` state, cache-aside for the event catalogue, rate limiting, idempotency keys. k6 benchmark comparing the 3 locking approaches. ADR on the chosen locking strategy.
- **Architecture:** monolith + Redis and BullMQ.
- **Milestone:** the benchmark table is published, comparing DB lock, optimistic lock and Redis lock.

### Phase 3 — Web app · `v0.4.0`

- **Features:** register and log in, event list (SSR/ISR), real-time seat map drawn from the layout of the event, for both ways of selling, seat hold with countdown. Organizers set up an event in the browser: create it, add its sections, draw its layout in an editor, publish it, and open their own drafts again. The API client is generated from OpenAPI (Orval). UI kept minimal: admins use the API. The purchase flow ends at a held order until Phase 6.
- **Prepares for the split:** the browser uses only the public API in the contract, and seat updates reach the Socket.IO gateway through one interface, so only its source changes later.
- **Its design decides** how the browser keeps the refresh token, which the API returns in the response body.
- **Architecture:** + Next.js web app and a Socket.IO gateway with the Redis adapter. The API is still one application.
- **Milestone:** a live demo of two browsers competing for the same seat; one wins, and the other sees it taken instantly. The demo also runs as a Playwright test with two API instances.

### Phase 4 — Events & first service · `v0.5.0`

- **Features:** `asyncapi.yaml`, outbox table and relay worker, Kafka, notification-service as the first separate service, idempotent consumer, retry with backoff and dead-letter topic, correlation ID across HTTP, Kafka and logs, order email.
- **Its design decides** where notification-service records the events it has handled.
- **Architecture:** + Kafka and notification-service, the first separate service.
- **Milestone:** `OrderCreated` travels from the monolith to notification-service and an email arrives in Mailpit. Stop notification-service during traffic, start it again, and no email is lost or sent twice.

### Phase 5 — Service split · `v0.6.0`

- **Features:** saga diagram, api-gateway, event-service, booking-service, one database per service. The phase design decides which service owns accounts and sessions.
- **Optional (first to cut):** gRPC for internal gateway → service calls.
- **Architecture:** the monolith becomes api-gateway, event-service and booking-service. The public API does not change.
- **Milestone:** the contract check, the browser tests of Phase 3 and the 100-request test of Phase 1 pass unchanged against the split system.

### Phase 6 — Payment saga · `v0.7.0`

- **Features:** payment-service with simulated latency and failure rate; `PaymentSucceeded` / `PaymentFailed` handling; compensation that releases seats; tickets issued for a paid order, which adds the `paid` and `confirmed` states; no double charge on retry; checkout and order status in the web app.
- **Architecture:** + payment-service.
- **Milestone:** stop payment-service during traffic, start it again, and no order is lost (NFR-03).

### Phase 7 — Observability & scale · `v0.8.0`

- **Features:** OpenTelemetry tracing into Jaeger, Prometheus metrics and Grafana dashboards, virtual waiting room (Redis sorted set), k6 run at 5,000 virtual users, runbook, a simulated incident with a written postmortem.
- **Architecture:** + waiting room, OpenTelemetry, Prometheus and Grafana.
- **Milestone:** NFR-01 to NFR-04 are all verified with recorded evidence.

### Phase 8 — Release · `v1.0.0`

- **Features:** deploy to a VPS (Terraform + Docker Compose), staging/prod CI/CD pipelines, Helm charts on kind.
- **Portfolio deliverables:**
  - README with architecture diagram, ADR index and benchmark table
  - demo video of about 2 minutes
  - public live demo link
  - blog post: _"3 ways to prevent double-selling tickets — and the numbers"_
- **Architecture:** the same services on a VPS with Docker Compose; Helm charts are validated on kind.
- **Milestone:** the public demo link works and `v1.0.0` is tagged.

## 3. Scope-cut order

If a phase falls behind, **cut scope, never extend the timeline**. Drop items in this order:

1. gRPC (Phase 5, optional)
2. Virtual waiting room (Phase 7)
3. Kubernetes / Helm on kind (Phase 8)

The following are **never cut**: correctness (NFR-01), the outbox and idempotent consumers, AC tests, and the benchmark.

## 4. Outcomes checklist

When the roadmap is complete, the project must be able to show, with code and data, each of the following:

- [ ] DB lock vs. optimistic lock vs. Redis lock for preventing double-selling, backed by k6 numbers.
- [ ] Outbox + idempotent consumer: events are never lost and never processed twice.
- [ ] Saga with compensation when payment fails.
- [ ] Cache stampede protection and cache invalidation when data changes.
- [ ] Scaling WebSockets across instances with the Redis adapter.
- [ ] Load-test results before and after optimisation.
