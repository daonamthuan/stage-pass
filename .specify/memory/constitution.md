# StagePass Constitution

StagePass is an online ticketing platform for live events, with numbered seats and standing sections. It is built to stay fair, fast and trustworthy during high-demand on-sales.

This file holds the non-negotiable principles and governance. Three companion documents are **part of this constitution** and carry the same authority. Every Spec Kit command (`/speckit-specify`, `/speckit-plan`, `/speckit-tasks`, `/speckit-analyze`, `/speckit-implement`, …) MUST read them together with this file:

| Document | Contains |
| --- | --- |
| [specs/mission.md](../../specs/mission.md) | Vision, users and roles, core capabilities, order lifecycle, NFR-01–NFR-04, success criteria, non-goals |
| [specs/tech-stack.md](../../specs/tech-stack.md) | Technology choices, cost policy, mandatory architecture patterns, engineering conventions |
| [specs/roadmap.md](../../specs/roadmap.md) | Phases 0–8 with their architecture and milestones, scope-cut order |

After Phase 0, a command that works on a feature MUST also read the design of its phase, `docs/design/phase-N.md`.

If this file and a companion document disagree, the companion document holds the detail and this file holds the principle. Fix the inconsistency through an amendment.

## Core Principles

### I. Spec Is the Source of Truth
No production code is written for a feature before the owner has approved its spec. The spec and the code share one pull request, and the spec comes first. Behaviour changes start with a spec change. A story is one task and has exactly one spec, in `specs/NNN-short-name/` with `spec.md`, `plan.md` and `tasks.md`, where NNN is the number of the task. Spec `001` is older and holds several stories ([ADR 0006](../../docs/adr/0006-one-story-per-feature.md)).

### II. Contract-First
REST endpoints are defined in OpenAPI (`packages/contracts/openapi.yaml`) and events in AsyncAPI (`packages/contracts/asyncapi.yaml`) **before** they are implemented. Types and clients are generated from the contracts, never hand-written. CI fails if the implementation drifts from the contracts.

### III. Every Acceptance Criterion Is Tested (NON-NEGOTIABLE)
Acceptance criteria are written as Given/When/Then and carry a code `AC-NN.M` (feature `007` → `AC-07.1`). Each AC has at least one test whose name contains its code, and that test MUST pass before merge. The only exception is an AC that a later feature replaces: it is marked as superseded in its spec, and its test is removed in the pull request that replaces it. Writing tests before or after the code is allowed. Test-first is recommended for concurrency and saga behaviour. Concurrency tests run against real Postgres/Redis/Kafka (Testcontainers); never mock the database in them.

### IV. Correctness Before Performance (NON-NEGOTIABLE)
A seat is sold at most once, a standing section never sells more places than it has, and a customer is never charged twice, under any load (NFR-01). No optimisation may weaken these guarantees. Performance work starts only after correctness is proven and measured.

### V. Evolve the Architecture in Stages
Start as a NestJS modular monolith. Split into services, add infrastructure and adopt technologies only in the roadmap phase that calls for them. Use only technologies listed in `specs/tech-stack.md`. Anything else requires an amendment.

### VI. Explicit State Machines
Order, seat and payment state changes go only through explicit, tested transitions. The order lifecycle is defined in `specs/mission.md`.

### VII. Reliable Messaging
Events are published through a transactional outbox and consumed idempotently (`processed_events`). Failed messages are retried with backoff and then sent to a dead-letter topic. There are no dual writes to the database and the broker.

### VIII. Observability Is Part of Done
Every request carries a correlation ID across HTTP, Kafka and logs (NFR-04). Features ship with structured logs, traces and metrics for their critical paths.

### IX. Simplicity and Scope Discipline
Prefer the simplest design that meets the ACs and NFRs. When behind schedule, cut scope in the roadmap's agreed order; never extend the timeline. Keep the UI minimal: the purchase flow, and what an organizer needs to set up and draw an event.

## Security and Configuration

- Secrets are never committed. Only `.env.example` with placeholder values is committed. Real secrets live in GitHub Secrets and on the host.
- Authentication uses JWT. Authorization uses roles (customer, organizer, admin) and is enforced server-side.
- Mutating booking and payment endpoints accept an `Idempotency-Key`.

## Development Workflow and Quality Gates

- **Flow:** `/speckit-specify` → `/speckit-clarify` → `/speckit-plan` → `/speckit-tasks` → `/speckit-analyze` → draft PR → **gate 1:** the owner approves the spec → `/speckit-implement` → CI is green → **gate 2:** `/speckit-converge` and `staff-reviewer`, for a risky task also CodeRabbit, then the owner's review → merge.
- **Phase design:** every roadmap phase after Phase 0 starts with `docs/design/phase-N.md`, reviewed by an agent and then approved by the owner: shared entities, state machines, shared decisions and the ordered list of stories with what each one needs.
- **One task, one branch, one pull request:** every piece of work is a task `TASK-NNN` in [docs/tasks.md](../../docs/tasks.md), done on the branch `feature/NNN` and delivered whole ([ADR 0006](../../docs/adr/0006-one-story-per-feature.md)). Merged alone, it leaves CI green. Tasks that do not affect each other may run in parallel. Work that changes behaviour or architecture is a story with a spec and ACs. Bugs, chores and documents skip gate 1 and go through gate 2 without `/speckit-converge`.
- **Branches:** always `feature/NNN`, with the number of the task. Branches are created manually; Spec Kit does not create them.
- **`main`** is protected: changes go in through pull requests only, with linear history.
- **Commits:** Conventional Commits referencing AC codes where relevant. A branch has at most two commits, the spec and then the contract, code and tests, and every correction is folded into the commit it corrects. After gate 1, a change to an AC, the contract or the data model needs a new approval. Pull requests are rebase-merged, so the commits of the branch land on `main` as they are.
- **Code style:** all code, including generated code, follows [docs/coding-standards.md](../../docs/coding-standards.md). ESLint and Prettier enforce it in CI. Their configs are created in Phase 0.
- **Decisions:** architectural decisions are recorded as ADRs in `docs/adr/NNNN-title.md`.
- **Definition of Ready:**
  - every AC has a code
  - new or changed endpoints and events are designed in the feature's `contracts/`
  - no `[NEEDS CLARIFICATION]` markers remain
  - `plan.md` and `tasks.md` exist, and the findings of `/speckit-analyze` are resolved
  - the owner has explicitly approved the spec, plan and tasks, in the chat with the agent or in a comment on the pull request, and the pull request names the approved commit
- **Definition of Done:**
  - every AC that is not superseded has a passing test
  - CI is green: lint, format check, typecheck, tests and the contract check
  - docs and ADRs are updated
  - the PR has been reviewed by the `staff-reviewer` agent, for a risky task also by CodeRabbit, and then by the owner
  - `CHANGELOG.md` is updated via release-please

## Governance

- This constitution, including its three companion documents, overrides all other practices and guidance files (`CLAUDE.md` included).
- **Amendments** are made by pull request. Each one must include an ADR explaining the change and its consequences, update this file's version, and update any affected templates.
- **Versioning** follows semantic versioning:
  - MAJOR: a principle is removed or redefined
  - MINOR: a principle or section is added
  - PATCH: wording or clarification only
- Every plan's Constitution Check and every PR review verifies compliance. A deviation must be justified in the plan's Complexity Tracking table, or rejected.

**Version**: 2.3.0 | **Ratified**: 2026-12-07 | **Last Amended**: 2026-12-26
