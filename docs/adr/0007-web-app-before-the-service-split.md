# ADR 0007: Build the web app before splitting the services

- **Status**: Accepted
- **Date**: 2026-12-23
- **Constitution**: 2.0.0 → 2.1.0 (MINOR), the phases in [roadmap.md](../../specs/roadmap.md) the phase numbers in [tech-stack.md](../../specs/tech-stack.md), and the non-goal about microservices in [mission.md](../../specs/mission.md)

## Context

The roadmap built the API as a monolith, split it into services, added the payment saga, and only then started the web app. Two problems with that:

- The first person to use the API through a real screen would be there after the split. A contract that is awkward to build a screen on is cheap to change in a monolith and expensive across services.
- Two phases were too large. Phase 3 introduced Kafka, the outbox and the first consumer, and split every service at the same time. Phase 6 mixed observability, load and Kubernetes.

## Decision

The web app comes after Redis and before any split, and the two large phases are divided.

| New phase | Content                                                                                           | Was                                                          |
| --------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| 1         | Booking on a monolith, without the optimistic-lock variant and with the order states up to `held` | 1                                                            |
| 2         | Redis, optimistic-lock variant, benchmarks                                                        | 2, and part of 1                                             |
| 3         | Web app                                                                                           | 5, without checkout                                          |
| 4         | Events, with notification-service as the first service                                            | part of 3, and the dead-letter topic and correlation ID of 4 |
| 5         | Service split                                                                                     | part of 3                                                    |
| 6         | Payment saga, with checkout in the web app                                                        | 4, and checkout from 5                                       |
| 7         | Observability and scale                                                                           | 6, without Kubernetes                                        |
| 8         | Release, with Kubernetes                                                                          | 7, and part of 6                                             |

- **The web app waits for Phase 2**, because the hold countdown needs holds that expire.
- **The web app is ready for the split.** The browser uses only the public API in the contract. Seat updates reach the Socket.IO gateway through one interface: inside the monolith first, from Kafka later.
- **One small service comes first.** notification-service proves the whole event path (outbox, Kafka, idempotent consumer, retries, correlation ID) where a mistake costs an email and not a seat.
- **The split is proven by tests that already exist.** The contract check, the browser tests and the 100-request test pass unchanged before and after it.

- **The stage letters are gone.** The roadmap numbered the architecture A to G next to the phases, and in the new order the two lists matched almost one to one. Each phase now says in words what the system looks like.

Documents written before this ADR (ADRs 0001 to 0005 and the specs of features `001` and `002`) keep their old phase numbers. Read them with the table above. "Stage A" in them is the monolith of phases 0 and 1.

## Consequences

- There is something to show from Phase 3 on, and the browser tests become the safety net for the split.
- The purchase flow in the browser ends at a held order until Phase 6.
- The source of the seat updates is rewritten once, in Phase 5.
- Kafka, the split and the saga come later. If the project stopped early, those would be missing instead of the web app. The scope-cut order stays the same, and the outbox and idempotent consumers are still never cut.
- There are eight phases after Phase 0 instead of seven, each with its own release.
- The order state machine grows with the phases: `held` and `cancelled` in Phase 1, `expired` in Phase 2, `paid` and `confirmed` in Phase 6.
- Two milestones ask for more than before. Phase 3 also needs the two-browser demo as an automated test, and Phase 4 a restart without a lost or repeated email.

## Alternatives considered

- **Keep the order**: Kafka and the saga come sooner, but the contract is first used by a screen after the split.
- **Web app right after Phase 1**: even earlier, but holds would not expire yet, so the countdown would show something that does not happen.
- **A small screen in every story from Phase 1**: true slices from the browser to the database, but each story grows past the size guide of [ADR 0006](0006-one-story-per-feature.md) while the frontend tooling is still missing.
- **Payment inside the monolith before the split**: the flow would be complete sooner, but the saga, which is a goal of the project, would be built twice.
