# CLAUDE.md — StagePass

StagePass is an event ticketing / flash-sale platform whose core guarantee is **no double-sold seats under heavy concurrency**. The project follows **Spec-Driven Development (SDD)**.

## Read first

The constitution lives in `specs/` and overrides everything else, including this file:

- [specs/mission.md](specs/mission.md) — vision, roles, NFRs, guiding principles, non-goals.
- [specs/tech-stack.md](specs/tech-stack.md) — technology choices, mandatory patterns, conventions.
- [specs/roadmap.md](specs/roadmap.md) — phases, architecture migration, scope-cut order.

If a request conflicts with the constitution, stop and point out the conflict. Do not silently deviate.

## SDD workflow

Every feature follows this flow:

```
Issue (user story)
  → specs/NNN-feature/spec.md   what & why, acceptance criteria (Given/When/Then, AC-NN.M)
  → specs/NNN-feature/plan.md   design: API (OpenAPI delta), DB (Prisma schema), events (AsyncAPI delta), risks
  → specs/NNN-feature/tasks.md  ordered, small tasks; each AC mapped to at least one test task
  → code + tests                on branch feature/NNN
  → PR → review → merge
```

Rules:
- **Never write production code for a feature whose spec is not merged.** If asked to, offer to write or update the spec first.
- **Behaviour change = spec change first.** Update `spec.md` (and the contracts) before changing code.
- **Contracts first:** add or change endpoints in OpenAPI and events in AsyncAPI before implementing them. Generate types and clients; don't hand-write them.
- `NNN` is a zero-padded, sequential feature number (`001-auth`, `007-seat-hold`).
- Keep the phase order from the roadmap. Don't split services before Phase 3, and keep the UI minimal.

### SDD commands

Run the workflow with these slash commands (definitions in `.claude/commands/sdd/`):

| Command | Does |
| --- | --- |
| `/sdd:specify <description>` | Creates `specs/NNN-slug/spec.md` (what & why, ACs); asks whether to create branch `feature/NNN`. |
| `/sdd:clarify [NNN]` | Asks up to 5 questions to remove ambiguity; updates the spec. |
| `/sdd:plan NNN [notes]` | Writes `plan.md`, updates the contracts, records ADRs. |
| `/sdd:tasks NNN` | Writes `tasks.md`: small ordered tasks, each AC mapped to a test task. |
| `/sdd:analyze NNN` | Read-only consistency report across spec, plan, tasks, contracts and constitution. |
| `/sdd:implement NNN [Txxx]` | Implements **one** task, runs its tests, ticks it, then stops. |

Paths:
- **Templates:** `.claude/templates/`
- **Contracts:** `packages/contracts/openapi.yaml` and `packages/contracts/asyncapi.yaml`
- **ADRs:** `docs/adr/NNNN-title.md`

Spec status: `Draft → Clarified → Planned → Tasked → In Progress → Done`.

Numbering: feature `007` → story `US-07` → ACs `AC-07.1`, `AC-07.2`, …. Existing AC codes are never renumbered.

### Acceptance criteria format

```gherkin
US-07: Hold seats while booking
As a customer, I want to hold a seat for 10 minutes so I have time to pay.
AC-07.1 Given seat A1 is available, When I select A1,
        Then A1 becomes "held" and I see a 10:00 countdown
AC-07.2 Given 100 users select A1 within the same second,
        Then exactly 1 holds it and 99 receive 409 SEAT_UNAVAILABLE
AC-07.3 Given I hold A1 and do not pay, When 10 minutes pass,
        Then A1 returns to "available" and the order becomes "expired"
```

## Testing rule

- Every acceptance criterion has at least one test, and the test name contains the AC code, e.g. `it('AC-07.2: only one of 100 concurrent holds succeeds', …)`.
- All AC tests must be green before merge. Writing tests before or after the code is fine. **Test-first is recommended** for concurrency and saga behaviour.
- Use Testcontainers for integration tests against real Postgres / Redis / Kafka. Don't mock the database in concurrency tests.

## Definition of Ready (before implementation starts)

- The story has acceptance criteria with AC codes.
- The required endpoints and events exist in OpenAPI / AsyncAPI.
- No open questions remain in `spec.md`.
- `plan.md` and `tasks.md` are merged.

## Definition of Done

- Every AC has a test, and all tests pass.
- CI is green, including lint, typecheck, tests and the contract check.
- Docs and ADRs are updated (an ADR is required for any architectural decision or constitution change).
- The PR has been self-reviewed and reviewed by CodeRabbit.
- `CHANGELOG.md` is updated (via Conventional Commits / release-please).

## Conventions

- **Branches:** `feature/NNN` (spec number), `fix/NNN`, `chore/<short-name>`.
- **Commits:** Conventional Commits; reference AC codes where relevant, e.g. `feat(booking): release expired holds (AC-07.3)`.
- **Commit size:** small and focused. No giant commits.
- **Secrets:** never commit them. Commit only `.env.example` with placeholder values.
- **Language:** all repository artifacts (code, specs, docs, commits) are written in English.
