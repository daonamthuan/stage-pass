# Tasks NNN — <Feature name>

| Field | Value |
| --- | --- |
| **Spec** | [spec.md](spec.md) |
| **Plan** | [plan.md](plan.md) |
| **Last updated** | YYYY-MM-DD |

**Legend:** `[ ]` todo · `[x]` done · `[P]` can run in parallel with other `[P]` tasks in the same phase · `→ AC-NN.M` acceptance criterion covered · `(deps: T00X)` must be done first.
Each task is small, about 1–2 hours and one commit. Test names must contain the AC code.

## Phase 1 — Setup

- [ ] T001 …

## Phase 2 — Contracts

- [ ] T00X Update `packages/contracts/openapi.yaml` / `asyncapi.yaml` and regenerate types

## Phase 3 — Acceptance criteria

<!-- One block per AC. Test-first for concurrency and saga ACs (test task before implementation task). -->

### AC-NN.1 — <short title>
- [ ] T00X Test: `AC-NN.1: …` in `<path>` → AC-NN.1
- [ ] T00X Implement … → AC-NN.1 (deps: T00X)

## Phase 4 — Observability

- [ ] T0XX …

## Phase 5 — Docs & release

- [ ] T0XX Update ADRs / docs
- [ ] T0XX Update CHANGELOG (via Conventional Commits)

## Traceability

| AC | Tasks | Test file | Status |
| --- | --- | --- | --- |
| AC-NN.1 | T00X, T00X | `<path>` | ⬜ todo |

<!-- Status: ⬜ todo · 🟨 in progress · ✅ passing -->
