# Tasks

Every piece of work is a task with its own number, whatever kind of work it is ([ADR 0006](adr/0006-one-story-per-feature.md)). `TASK-007` is done on the branch `feature/007` and delivered in one pull request.

- **Number**: three digits, one higher than the highest number in this list on the latest `origin/main` and in the `feature/*` branches on GitHub. Never reused.
- **Row**: stories get theirs when the design of their phase is approved. Any other task adds its own row in its first commit.
- **Kind**: a `story` has a spec and passes both gates. A `bug`, `chore` or `docs` task has no spec of its own and passes gate 2 only. A `bug` is committed as `fix(NNN): …`.
- **Spec**: `to write` until the spec is on `main`. The pull request of a story links it. A bug links the spec it breaks, if there is one. The specs of tasks 006 to 013 and 041 are written from [the old documents of feature 002](../specs/002-user-auth/tasks.md).
- **Needs**: tasks that must be on `main` first.
- **Priority**: `p1` blocks another task, `p2` belongs to the current phase, `p3` can wait.
- **Status**: `to do` or `done`. The pull request of a task sets its own row to `done`. When this file conflicts, keep the changes of both sides.

## When you find a bug

The same rules hold for the owner and for an agent. What happens depends on where the bug is and what it breaks.

**In code that is not on `main` yet**: fix it in the branch that brings it, folded into the commit it corrects. It gets no number. This holds for a security hole too, because nobody runs that code yet. If that is not the branch you are working on, don't touch it: tell the owner which branch it is and what is wrong. A security hole that is not fixed before the merge goes to the owner first.

**On `main`, first ask whether someone could use it to attack the system.** If so, or if you are not sure, an agent tells the owner in the chat only and writes nothing about it on GitHub: the repository is public, and a commit, a test or a pull request gives a hole away as much as an issue does. The owner decides where it is recorded and how the fix is published. For everything else on `main`:

1. **It breaks a merged spec or is a plain error** such as an unexpected 500, now or as soon as a planned task uses the code: open a GitHub issue at once with the [bug form](../.github/ISSUE_TEMPLATE/bug.yml), unless one exists. The issue keeps the bug until the owner asks for the fix. Then it becomes a task of kind `bug` with the next number, its own row here and its own branch, and its pull request says `Closes #<issue>`. A fix that starts right away needs no issue.
2. **Otherwise, if the code does what its spec says, or no spec covers it**: it is not a bug. Tell the owner, who decides whether it becomes a story.
3. **An unreliable test, a script, CI or a document**: it is a `chore` or `docs` task. Tell the owner, who decides when it is done.

Don't fix a bug from `main` inside another task. If that task cannot go on without the fix, stop and tell the owner. Once they agree, the bug goes first, and the waiting task lists it under "Needs".

`gh issue list --label bug` shows the bugs that wait.

## List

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
| TASK-008 | Log in | story | 0 | [008](../specs/008-log-in/spec.md) | 007, 021 | p1 | done |
| TASK-009 | See your own account, and refuse calls without a token | story | 0 | [009](../specs/009-see-own-account/spec.md) | 008 | p1 | done |
| TASK-010 | Let an admin change a role | story | 0 | [010](../specs/010-change-role/spec.md) | 009 | p1 | done |
| TASK-011 | Create the first admin from configuration | story | 0 | [011](../specs/011-first-admin/spec.md) | 008 | p1 | done |
| TASK-012 | Stay logged in | story | 0 | [012](../specs/012-stay-logged-in/spec.md) | 010 | p1 | done |
| TASK-013 | Prove that logs hold no secrets and login is fast enough | story | 0 | to write | 011, 041 | p2 | to do |
| TASK-014 | Design Phase 1 | docs | 1 | – | 004 | p1 | done |
| TASK-015 | Remove the old documents of feature 002 | chore | 0 | – | 013 | p3 | to do |
| TASK-016 | Let the owner approve a spec in the chat | docs | – | – | 003 | p2 | done |
| TASK-017 | Show which test broke in the repository checks | chore | 0 | – | – | p2 | done |
| TASK-018 | Merge pull requests with a rebase | docs | – | – | 016 | p2 | done |
| TASK-019 | Let an admin disable an account | story | 0 | to write | 020 | p2 | to do |
| TASK-020 | Log out on all devices at once | story | 0 | [020](../specs/020-log-out-everywhere/spec.md) | 041 | p1 | done |
| TASK-021 | Let Postgres end a stalled transaction | bug | 0 | [007](../specs/007-register-account/spec.md) | 007 | p1 | done |
| TASK-022 | Say what happens when someone finds a bug | docs | – | – | – | p2 | done |
| TASK-023 | Browse upcoming events | story | 1 | [023](../specs/023-browse-events/spec.md) | 007 | p1 | done |
| TASK-024 | See the seat map of an event | story | 1 | [024](../specs/024-see-seat-map/spec.md) | 023 | p1 | done |
| TASK-025 | Create an event as a draft | story | 1 | [025](../specs/025-create-event/spec.md) | 010, 023 | p1 | done |
| TASK-026 | Hold a seat | story | 1 | [026](../specs/026-hold-seat/spec.md) | 010, 021, 024, 036, 042 | p1 | done |
| TASK-027 | Publish an event | story | 1 | [027](../specs/027-publish-event/spec.md) | 025 | p1 | done |
| TASK-028 | Hold several seats at once, or none | story | 1 | [028](../specs/028-hold-several-seats/spec.md) | 026 | p1 | done |
| TASK-029 | Add a section of seats with a price | story | 1 | to write | 024, 027 | p1 | to do |
| TASK-030 | See my orders | story | 1 | to write | 026 | p2 | to do |
| TASK-031 | Draw the layout of an event | story | 1 | to write | 029 | p2 | to do |
| TASK-032 | Cancel an order and free its seats | story | 1 | to write | 026 | p2 | to do |
| TASK-033 | Prove from the outside that one of 100 requests wins | story | 1 | to write | 011, 026, 027, 029 | p2 | to do |
| TASK-034 | Check the contract as a customer and as an organizer | chore | 1 | – | 013, 026, 027, 029 | p1 | to do |
| TASK-035 | Hold seats in a section | story | 1 | to write | 028, 034 | p2 | to do |
| TASK-036 | Use UTC on every database connection | bug | 0 | [008](../specs/008-log-in/spec.md) | 008 | p1 | done |
| TASK-037 | Stop a login test from failing by chance | chore | 0 | – | 008 | p2 | done |
| TASK-038 | Tick every box and delete the branch when a pull request is merged | docs | – | – | 018 | p2 | done |
| TASK-039 | Comment only what is complex or easy to misread, and remove the comments that explain simple things | chore | 0 | – | – | p2 | done |
| TASK-040 | Name the errors after their HTTP status, with an optional message | chore | 0 | – | 010 | p2 | done |
| TASK-041 | Log out | story | 0 | [041](../specs/041-log-out/spec.md) | 012 | p1 | done |
| TASK-042 | Record who created and changed every row, and when | story | 1 | [042](../specs/042-audit-columns/spec.md) | 012, 025 | p1 | done |
| TASK-044 | Apply the comment rule to the repository checks and the contract script | chore | 0 | – | 039 | p2 | done |
| TASK-045 | Name injected dependencies after their class, and use the Prisma enums instead of strings | chore | – | – | 028 | p2 | done |
| TASK-046 | Tell clients to try again when StagePass is overloaded | story | 1 | [046](../specs/046-answer-overload/spec.md) | 006, 028 | p2 | done |

<!-- prettier-ignore-end -->
