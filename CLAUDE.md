# CLAUDE.md — StagePass

StagePass is an event ticketing / flash-sale platform whose core guarantee is **no double-sold seats under heavy concurrency**. The project follows **Spec-Driven Development (SDD)**.

## Read first

The constitution overrides everything else, including this file:

- [.specify/memory/constitution.md](.specify/memory/constitution.md) — core principles, quality gates, governance (Spec Kit reads this).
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
  → specs/NNN-feature/tasks.md  the spec's user stories, each a result you can check; each AC mapped to at least one test
  → code + tests                on branch feature/NNN
  → PR → review → merge
```

Rules:

- **Never write production code for a feature whose spec is not merged.** If asked to, offer to write or update the spec first.
- **Behaviour change = spec change first.** Update `spec.md` (and the contracts) before changing code.
- **Contracts first:** add or change endpoints in OpenAPI and events in AsyncAPI before implementing them. Generate types and clients; don't hand-write them.
- `NNN` is a zero-padded, sequential feature number (`001-auth`, `007-seat-hold`).
- Keep the phase order from the roadmap. Don't split services before Phase 3, and keep the UI minimal.

### Spec Kit commands

The workflow runs on [GitHub Spec Kit](https://github.com/github/spec-kit). Its skills live in `.claude/skills/speckit-*/`, and its templates and scripts in `.specify/`.

| Command                          | Does                                                                                  |
| -------------------------------- | ------------------------------------------------------------------------------------- |
| `/speckit-specify <description>` | Creates `specs/NNN-feature-name/spec.md` (what & why, acceptance scenarios).          |
| `/speckit-clarify`               | Asks targeted questions to remove ambiguity; updates the spec.                        |
| `/speckit-plan [notes]`          | Writes `plan.md` (+ research, data model, contracts) and runs the Constitution Check. |
| `/speckit-checklist`             | Optional: requirement-quality checklist for the spec.                                 |
| `/speckit-tasks`                 | Writes `tasks.md`: the feature's stories, each with its tests and work items.         |
| `/speckit-analyze`               | Read-only consistency report across spec, plan, tasks and constitution.               |
| `/speckit-implement`             | Executes the tasks.                                                                   |
| `/speckit-converge`              | Compares the code with the spec and appends any remaining work as tasks.              |
| `/speckit-constitution`          | Amends `.specify/memory/constitution.md` (only through the amendment process).        |

StagePass rules on top of Spec Kit:

- **Branches are manual.** The Spec Kit git extension is not installed. Create `feature/NNN` yourself (matching the spec number) before or right after `/speckit-specify`.
- **AC codes.** Spec Kit's acceptance scenarios must carry codes: feature `007` → story `US-07` → ACs `AC-07.1`, `AC-07.2`, …. Existing codes are never renumbered.
- **Paths.** Shared contracts live in `packages/contracts/openapi.yaml` and `packages/contracts/asyncapi.yaml`. When `/speckit-plan` writes `specs/NNN-*/contracts/`, that copy is the reviewed proposal and merges with the docs PR. The same changes land in the shared files in the implementation PR, as its first change and before any code: CI checks the running API against the shared files, so they must never list endpoints that don't exist yet. ADRs go in `docs/adr/NNNN-title.md`.
- **Stories, not phases.** "Phase" means a roadmap phase only. Inside a feature, `tasks.md` is divided into stories, numbered like the user stories in `spec.md`; a story is a result someone can check, not a file to edit. One story = one task ID = one review; shared setup goes into the first story that needs it. The format is in `.specify/templates/overrides/tasks-template.md`, which wins over the "Phase" structure and the per-file tasks that the `speckit-*` skills describe. `/speckit-converge` appends an unnumbered `## Convergence` section. Features `001` and `002` keep their original task IDs.
- **Reporting.** Name stories, not task IDs, when reporting progress or proposing what comes next. Keep the status column of "Stories at a glance" up to date.
- **Implementation pace.** When running `/speckit-implement`, do one story at a time and stop for review. Never commit or push unless asked.
- **Upgrading Spec Kit.** Run `uv tool install --force specify-cli`, then `specify init --here --force --integration claude --script ps`. Check the diff of `.specify/memory/constitution.md` and the templates afterwards. Our tasks template lives in `.specify/templates/overrides/`; port any upstream change to it by hand.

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
- CI is green, including lint, format check, typecheck, tests and the contract check.
- Docs and ADRs are updated (an ADR is required for any architectural decision or constitution change).
- The PR has been self-reviewed and reviewed by CodeRabbit.
- `CHANGELOG.md` is updated (via Conventional Commits / release-please).

## Conventions

- **Architecture:** always build code cleanly and modularly, with proper architecture and separation of concerns. Never just bolt on a feature because it was asked for. If there is no easy way to build it naturally, and a refactor would make the whole thing clean, stop before you start the work and say so.
- **Code style:** follow [docs/coding-standards.md](docs/coding-standards.md) for every line of code you write or generate. Its rule IDs (e.g. `TS-ASYNC-001`) can be cited in reviews. ESLint and Prettier configs arrive in Phase 0. Until then, apply the rules by hand.
- **Branches:** `feature/NNN` (spec number), `fix/NNN`, `chore/<short-name>`.
- **Commits:** Conventional Commits; reference AC codes where relevant, e.g. `feat(booking): release expired holds (AC-07.3)`.
- **Commit size:** one focused commit per part of the work (setup, each user story); amend follow-ups into their part's commit instead of stacking new ones. PRs are squash-merged ([ADR 0003](docs/adr/0003-commit-granularity.md)).
- **Secrets:** never commit them. Commit only `.env.example` with placeholder values.
- **Language:** all repository artifacts (code, specs, docs, commits) are written in English.
