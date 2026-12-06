---
description: Break a feature plan into small, ordered, AC-traceable tasks
argument-hint: <feature number>
---

# /sdd:tasks

Turn a StagePass feature plan into an ordered task list.

**Arguments:** $ARGUMENTS
If no feature number is given, use the current `feature/NNN` branch; otherwise ask the user.

## Gate

- `specs/<NNN>-*/spec.md` and `plan.md` must exist, and the spec status must be `Planned` or later. Otherwise stop and name the missing step (`/sdd:plan NNN`).
- If `tasks.md` already exists, ask the user whether to regenerate it. Keep ticked tasks ticked.

## Steps

1. **Read** the spec, the plan, the contracts it references, and `CLAUDE.md` (Testing rule, Definition of Done).

2. **Write `tasks.md`** from `.claude/templates/tasks-template.md`:
   - Number tasks `T001`, `T002`, … in execution order.
   - **Each task is small:** about 1–2 hours and one Conventional Commit. Split anything bigger.
   - Each task states the files it touches and what "done" means.
   - Use `[P]` only for tasks in the same phase that touch different files and don't depend on each other.
   - Write dependencies as `(deps: T00X)`.
   - **Phases:**
     1. **Setup:** only what this feature needs, e.g. a module skeleton or a migration.
     2. **Contracts:** contract changes (already made by `/sdd:plan`) and regenerating types/clients.
     3. **Acceptance criteria:** one block per AC with a test task and implementation task(s), all tagged `→ AC-NN.M`.
        - Test names must start with the AC code, e.g. `AC-07.2: only one of 100 concurrent holds succeeds`.
        - **Test-first** (test task before implementation) is required for ACs involving concurrency, sagas or compensation. It is optional elsewhere.
        - Concurrency tests use Testcontainers with real Postgres/Redis/Kafka.
     4. **Observability:** logs, spans and metrics from the plan.
     5. **Docs and release:** ADR status, docs, CHANGELOG via Conventional Commits.
   - **Every AC must have at least one test task.** Every task must trace back to an AC or a plan section.

3. **Fill in the traceability table:** AC → tasks → test file → status `⬜ todo`.

4. **Update the spec status** to `Tasked` and its `Last updated` date.

5. **Report:**
   - the number of tasks per phase
   - the AC coverage (should be N/N)
   - the critical-path tasks
   - the next step: `/sdd:analyze NNN`, then `/sdd:implement NNN`

## Rules

- Do not write application code.
- Never commit or push.
