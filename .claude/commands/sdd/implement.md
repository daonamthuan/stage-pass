---
description: Implement exactly one task from a feature's tasks.md, run its tests, then stop for review
argument-hint: <feature number> [task id, e.g. T004]
---

# /sdd:implement

Implement **one** task of a StagePass feature, then stop.

**Arguments:** $ARGUMENTS
The first argument is the feature number; the optional second argument is a task ID. If no feature number is given, use the current `feature/NNN` branch; otherwise ask the user.

## Gate: Definition of Ready

Read `specs/<NNN>-*/spec.md`, `plan.md` and `tasks.md`. Stop and name the missing step if:
- `tasks.md` is missing (`/sdd:tasks NNN`)
- the spec still has `[NEEDS CLARIFICATION` markers or open questions (`/sdd:clarify NNN`)
- the endpoints or events this task needs are missing from `packages/contracts/` (`/sdd:plan NNN`)

If this is a git repo and the current branch isn't `feature/NNN`, warn the user and ask (AskUserQuestion) whether to switch to `feature/NNN` or continue on the current branch.

## Steps

1. **Pick the task.**
   - If a task ID was given, use it. If its dependencies aren't ticked, warn and ask whether to continue.
   - Otherwise take the first unchecked task whose `(deps: …)` are all ticked.
   - If every task is ticked, go to the **All done** step below.

2. **Load context.** Read the parts of the spec, plan and contracts the task refers to, the constitution sections that apply, and the existing code around the files it touches. Follow existing patterns.

3. **Implement only this task.**
   - Stay within the files and scope the task describes. If the task turns out to be wrong or too big, stop and suggest fixing `tasks.md` instead of improvising.
   - **Test tasks:** each test name starts with its AC code, e.g. `it('AC-07.2: only one of 100 concurrent holds succeeds', …)`. Concurrency tests use Testcontainers against real Postgres/Redis/Kafka. Never mock the database in them.
   - **Implementation tasks:** match the contracts exactly (paths, status codes, error codes, payloads). Use generated types; don't hand-write them. Go through the state machine for every state change. Add the logs, spans and metrics the plan names.
   - Never put secrets in code. Add new config keys to `.env.example` with placeholder values.
   - If the task reveals a behaviour change, stop. The spec must change first (`/sdd:clarify NNN`).

4. **Verify.** If the monorepo exists, run the relevant tests plus lint and typecheck for the affected packages. Report failures honestly. Do not tick a task whose tests fail, unless it is a test-first task that is expected to fail until its implementation task; say so explicitly.

5. **Update the artifacts.**
   - Tick the task (`[x]`) in `tasks.md`.
   - Update its row in the traceability table: `🟨 in progress`, or `✅ passing` once all the AC's tasks are done and its tests pass.
   - Set the spec status to `In Progress` (or `Done` when all tasks are ticked). Update `Last updated`.

6. **Stop and report.** Do not start the next task.
   - the task done and the files changed
   - the test, lint and typecheck results
   - a suggested Conventional Commit message, e.g. `feat(booking): hold seats with Redis lock (AC-07.2)`
   - the next task in line

## All done

When every task is ticked:
1. Check the Definition of Done in `CLAUDE.md` and report each item.
2. Suggest running `/sdd:analyze NNN` one last time.
3. Suggest opening a PR from `feature/NNN`.

## Rules

- One task per run.
- Never commit, push or open a PR unless the user explicitly asks.
