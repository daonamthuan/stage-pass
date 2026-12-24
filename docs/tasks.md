# Tasks

Every piece of work is a task with its own number, whatever kind of work it is ([ADR 0006](adr/0006-one-story-per-feature.md)). `TASK-007` is done on the branch `feature/007` and delivered in one pull request.

- **Number**: three digits, one higher than the highest number in this list and in the `feature/*` branches on GitHub. Never reused.
- **Row**: stories get theirs when the design of their phase is approved. Any other task adds its own row in its first commit.
- **Kind**: a `story` has a spec and passes both gates. A `fix`, `chore` or `docs` task has no spec of its own and passes gate 2 only.
- **Spec**: `to write` until the spec is on `main`. The pull request of a story links it. The specs of tasks 006 to 013 are written from [the old documents of feature 002](../specs/002-user-auth/tasks.md).
- **Needs**: tasks that must be on `main` first.
- **Priority**: `p1` blocks another task, `p2` belongs to the current phase, `p3` can wait.
- **Status**: `to do` or `done`. The pull request of a task sets its own row to `done`. When this file conflicts, keep the changes of both sides.

<!-- prettier-ignore-start -->

| ID | Title | Kind | Phase | Spec | Needs | Priority | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TASK-001 | Set up the monorepo, local database and CI | story | 0 | [001](../specs/001-monorepo-foundation/spec.md) | – | p1 | done |
| TASK-002 | Specify user accounts and roles | docs | 0 | [002](../specs/002-user-auth/spec.md) | 001 | p1 | done |
| TASK-003 | Work in small tasks with two review gates | docs | – | – | – | p1 | done |
| TASK-004 | Plan the web app first, and small specs for feature 002 | docs | – | – | 003 | p1 | done |
| TASK-005 | Clean up comments and check the local database over TCP | chore | 0 | – | 003 | p1 | done |
| TASK-006 | Answer every error in one format | story | 0 | [006](../specs/006-error-format/spec.md) | 005 | p1 | done |
| TASK-007 | Register an account | story | 0 | [007](../specs/007-register-account/spec.md) | 006 | p1 | done |
| TASK-008 | Log in | story | 0 | to write | 007, 021 | p1 | to do |
| TASK-009 | See your own account, and refuse calls without a token | story | 0 | to write | 008 | p1 | to do |
| TASK-010 | Let an admin change a role | story | 0 | to write | 009 | p1 | to do |
| TASK-011 | Create the first admin from configuration | story | 0 | to write | 008 | p1 | to do |
| TASK-012 | Stay logged in and log out | story | 0 | to write | 010 | p1 | to do |
| TASK-013 | Prove that logs hold no secrets and login is fast enough | story | 0 | to write | 011, 012 | p2 | to do |
| TASK-014 | Design Phase 1 | docs | 1 | – | 004 | p1 | to do |
| TASK-015 | Remove the old documents of feature 002 | chore | 0 | – | 013 | p3 | to do |
| TASK-016 | Let the owner approve a spec in the chat | docs | – | – | 003 | p2 | done |
| TASK-017 | Show which test broke in the repository checks | chore | 0 | – | – | p2 | done |
| TASK-018 | Merge pull requests with a rebase | docs | – | – | 016 | p2 | done |
| TASK-019 | Let an admin disable an account | story | 0 | to write | 012 | p2 | to do |
| TASK-021 | Let Postgres end a stalled transaction | fix | 0 | – | 007 | p1 | done |

<!-- prettier-ignore-end -->
