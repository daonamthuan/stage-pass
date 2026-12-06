---
description: Read-only consistency check across spec, plan, tasks, contracts and constitution
argument-hint: <feature number>
---

# /sdd:analyze

Check that a StagePass feature's artifacts are consistent and complete. **This command is strictly read-only: never create, edit or delete any file.**

**Arguments:** $ARGUMENTS
If no feature number is given, use the current `feature/NNN` branch; otherwise ask the user.

## Inputs

Read whatever exists:
- `specs/<NNN>-*/spec.md`, `plan.md`, `tasks.md`
- `packages/contracts/openapi.yaml`, `packages/contracts/asyncapi.yaml`
- `docs/adr/` (ADRs linked from the plan)
- `specs/mission.md`, `specs/tech-stack.md`, `specs/roadmap.md`
- `CLAUDE.md` (Definition of Ready / Done)

A missing artifact is itself a finding, e.g. "plan.md missing → run /sdd:plan". Analyze what is there.

## Checks

| # | Check | Severity if failed |
| --- | --- | --- |
| 1 | Conflicts with the constitution (tech not in the stack, broken principle, wrong roadmap phase or stage) | CRITICAL |
| 2 | An AC has no test task in `tasks.md` | CRITICAL |
| 3 | An endpoint or event in the plan is missing from the contracts, or the contract differs (path, status code, error code, payload) | HIGH |
| 4 | `[NEEDS CLARIFICATION` markers or open questions remain | HIGH |
| 5 | An AC can't be tested as written (no observable outcome, vague terms) | HIGH |
| 6 | A state transition isn't allowed by the order lifecycle in `specs/mission.md` | HIGH |
| 7 | A task doesn't trace to any AC or plan section; a plan item has no task | MEDIUM |
| 8 | A concurrency or saga AC isn't test-first, or its test isn't an integration test against real infrastructure | MEDIUM |
| 9 | Terminology inconsistent across artifacts (state names, error codes, role names, AC codes) | MEDIUM |
| 10 | Duplicate or overlapping ACs or tasks; tasks too large (more than one commit) | LOW |
| 11 | Missing observability, ADR links or `Last updated` dates; status line out of date | LOW |

## Output

1. **Findings table**, sorted by severity:

   | ID | Severity | Location (file:section) | Finding | Suggested fix |
   | --- | --- | --- | --- | --- |

2. **Coverage summary:**
   - ACs with test tasks: X/Y
   - plan items with tasks: X/Y
   - contract operations covered: X/Y

3. **Definition of Ready:** pass or fail for each item in `CLAUDE.md`.

4. **Verdict:** `Ready to implement` (no CRITICAL or HIGH findings) or `Not ready`. Name the next command to run, e.g. `/sdd:clarify NNN`, `/sdd:plan NNN`, `/sdd:tasks NNN` or `/sdd:implement NNN`.

If there are no findings, say so and show only the coverage summary and verdict.
