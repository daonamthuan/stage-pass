# StagePass — Mission

> Part of the StagePass constitution: [`.specify/memory/constitution.md`](../.specify/memory/constitution.md) (principles and governance) plus `specs/mission.md`, `specs/tech-stack.md` and `specs/roadmap.md`.
> The constitution is the single source of truth. Every feature spec, plan and line of code must be consistent with it.

## 1. Vision

> **StagePass makes buying tickets for live events fair, fast and trustworthy, even in the first minutes of a sold-out on-sale.**

StagePass is an online ticketing platform for concerts, theatre, sports and other live events, with numbered seats and standing sections. Organizers publish events, with a seat map that can be drawn for each one. Fans pick exact seats or, at large events, a section: in a seated section the platform picks the seats, and in a standing section a ticket is for a place without a number. They hold them while they pay, and get their tickets by email.

**A place in a standing section counts as a seat** in these documents and in the API, unless they say otherwise. It is held, sold and released in the same way, and only has no row and no number ([ADR 0010](../docs/adr/0010-standing-and-seated-sections.md)).

### The problem

High-demand on-sales are where most ticketing platforms fail their users:

- **Fans** face crashing pages, seats that vanish at checkout, double charges, and tickets that turn out to be invalid because the same seat was sold twice.
- **Organizers** lose revenue and reputation when the platform goes down or oversells. Refunds and angry customers follow.

### Our value

| For            | StagePass offers                                                                                                                                |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| **Fans**       | A live seat map, a guaranteed hold on their seats while they pay, a clear countdown, a fair queue when demand spikes, and instant confirmation. |
| **Organizers** | Simple event, venue and pricing setup, plus confidence that every ticket sold is valid and the platform stays up on launch day.                 |
| **Operators**  | A system that is observable, recovers on its own from failures, and scales for traffic peaks.                                                   |

### Product guarantees

1. **A seat is sold at most once**, and a standing section never sells more places than it has. No double booking, under any load (NFR-01).
2. **A held seat stays held** until the hold expires or the order ends.
3. **A customer is never charged twice** for the same order, even when they retry.
4. **No order is lost.** Every order reaches a final state (confirmed, expired or cancelled), even if part of the system fails (NFR-03).

## 2. Users and roles

| Role          | Description                                                                        |
| ------------- | ---------------------------------------------------------------------------------- |
| **Customer**  | Browses events, picks seats or a section, holds seats, pays, and receives tickets. |
| **Organizer** | Creates and manages events, venues, seat maps and ticket types.                    |
| **Admin**     | Operates the platform: manages users and organizers, monitors orders.              |

## 3. Core capabilities

1. **Authentication & authorization** — registration, login (JWT), role-based access (customer / organizer / admin).
2. **Event catalogue** — list and view events; fast, cached reads.
3. **Real-time seat map** — drawn from the layout of the event, if it has one. Availability updates live for every viewer: for each seat, or, when the event is sold by section, only whether a section still has seats.
4. **Seat hold** — a customer holds seats for a limited time (10 minutes) with a visible countdown; unpaid holds expire and seats are released automatically.
5. **Checkout & payment** — order creation, payment (simulated provider with latency and random failures), confirmation or compensation.
6. **Notifications** — ticket confirmation and order status emails.
7. **Organizer management** — create events, venues, seats, ticket types and the layout of each event, and choose whether customers pick seats or a section, and which of those sections are standing.
8. **Flash-sale protection** — rate limiting, idempotent requests and a virtual waiting room for traffic spikes.

### Order lifecycle

Every order follows one state machine. No code may change an order's state outside it:

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> held: seats locked
    held --> paid: PaymentSucceeded
    paid --> confirmed: tickets issued
    held --> expired: hold TTL elapsed
    held --> cancelled: PaymentFailed / customer cancels
    pending --> cancelled: seats unavailable
    confirmed --> [*]
    expired --> [*]
    cancelled --> [*]
```

Terminal states: `confirmed`, `expired`, `cancelled`. Every move into `expired` or `cancelled` releases the seats (this is the compensation step). The exact transition table is defined in the phase design, and each story's spec covers the transitions it adds.

## 4. Non-functional requirements

| ID         | Requirement                                                                  | How it is verified                                                      |
| ---------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| **NFR-01** | **0 double-sold seats** in every load scenario.                              | k6 contention scenarios plus a DB consistency check after every run.    |
| **NFR-02** | Booking API **p95 < 300 ms** at **2,000 concurrent** virtual users.          | k6 load test in staging; results recorded in a load-test report.        |
| **NFR-03** | **No lost events** when any service restarts.                                | Restart / kill tests during traffic; reconcile orders against events.   |
| **NFR-04** | Every request carries a **correlation ID** and is traceable across services. | Distributed traces in Jaeger; correlation ID present in every log line. |

NFR-01 is non-negotiable. A faster system that sells a seat twice is a failed system.

## 5. Success criteria

StagePass is ready for real on-sales when it meets these targets. Each one is measured in staging with production-like load before a release, and monitored in production afterwards.

| Area                 | Target                                                                                                                                                                                       |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Ticket integrity** | 0 double-sold seats and 0 duplicate charges across all orders (NFR-01).                                                                                                                      |
| **On-sale capacity** | Serves a peak of 5,000 concurrent buyers on one on-sale, with booking p95 < 300 ms at 2,000 concurrent buyers (NFR-02). Excess traffic goes to the waiting room instead of producing errors. |
| **Availability**     | ≥ 99.9% availability of the purchase flow during an on-sale window.                                                                                                                          |
| **Order completion** | 100% of orders reach a final state (confirmed, expired or cancelled) within 15 minutes of creation. No order is lost after a component failure (NFR-03).                                     |
| **Recovery**         | Any single service can restart during an on-sale without manual data fixes. Recovery time is under 5 minutes.                                                                                |
| **Operability**      | Any customer complaint can be traced end-to-end from its correlation ID (NFR-04). Dashboards and alerts cover the purchase flow.                                                             |
| **Delivery quality** | Every acceptance criterion (`AC-NN.M`) can be followed from its spec, to its test, to the code that satisfies it.                                                                            |

Design choices that affect these targets, such as the seat-locking strategy, are decided with measured data and recorded in an ADR.

## 6. Guiding principles

1. **The spec is the source of truth.** No code is written for a feature before the owner has approved its spec. To change behaviour, change the spec first.
2. **Contract-first.** REST endpoints are defined in OpenAPI and events in AsyncAPI _before_ implementation. Types and clients are generated from the contracts, and CI checks that the code still matches them.
3. **Every acceptance criterion is tested.** ACs are written as Given/When/Then and carry a code `AC-NN.M`. Each AC has at least one test whose name includes that code, and the test must pass before merge, unless a later feature has superseded the AC. Test-first is recommended for concurrency and saga behaviour.
4. **Correctness over performance.** Optimise only after correctness is proven and measured.
5. **Modular monolith first.** Start as one NestJS application with clear module boundaries. Split into services only when the roadmap says so.
6. **One state machine per aggregate.** Order (and seat/payment) state changes go through explicit, tested transitions.
7. **Reliable messaging.** Events are published through an outbox and consumed idempotently. No dual writes.
8. **Observability is mandatory.** Structured logs, traces and metrics are part of "done", not an afterthought.
9. **Cut scope, not time.** When behind schedule, drop scope in the agreed order (see roadmap) rather than extend the timeline.

## 7. Non-goals and pitfalls to avoid

- Adding a separate service before the roadmap phase that calls for it.
- Spending time polishing the UI beyond the core purchase flow (browse → pick seats or a section → hold → pay → ticket) and the screens with which an organizer sets up and draws an event.
- Huge, unreviewable pull requests. Keep every story small.
- Skipping tests.
- Committing secrets. Use `.env.example`; real secrets live in GitHub Secrets.
- Adopting paid managed services (e.g. RDS, MSK) before the scale or the operational load justifies the cost. Start with self-hosted open-source components and switch through an ADR when the numbers support it.

## 8. Amending the constitution

The constitution (`.specify/memory/constitution.md`, `mission.md`, `tech-stack.md`, `roadmap.md`) changes only through a pull request that includes an ADR explaining the change and its consequences, and bumps the version in `.specify/memory/constitution.md`. Feature specs that conflict with the constitution must be rejected or must first trigger an amendment.
