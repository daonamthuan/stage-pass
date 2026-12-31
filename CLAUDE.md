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

**Every piece of work is a task `TASK-NNN` in [docs/tasks.md](docs/tasks.md)**, done on the branch `feature/NNN` and delivered whole in one PR ([ADR 0006](docs/adr/0006-one-story-per-feature.md)). A **story** is a task that changes behaviour or architecture: it has a spec in `specs/NNN-short-name/`, with the same number. The items in that spec's `tasks.md` are the task's checklist: they have no number, branch or PR of their own.

Every roadmap phase after Phase 0 starts with a short design, `docs/design/phase-N.md`: shared entities, state machines, shared decisions and the ordered list of stories with what each one needs. `staff-reviewer` reads it first, then the owner approves it. Read it before you specify or plan a story of that phase. If a story proves it wrong, change it in that story's spec commit. After that, every story follows this flow:

```
TASK-NNN in docs/tasks.md       branch feature/NNN from the latest main
  → /speckit-specify            spec.md: what & why, acceptance criteria (Given/When/Then, AC-NN.M)
  → /speckit-clarify            asks the owner what the spec leaves open
  → /speckit-plan               plan.md: API (OpenAPI delta), DB (Prisma schema), events (AsyncAPI delta), risks
  → /speckit-tasks              tasks.md: the checklist of TASK-NNN; each AC mapped to at least one test
  → /speckit-analyze            resolve its findings, commit the spec, open a draft PR titled feat(NNN): …
  ■ GATE 1: spec                the owner approves the commit, in the chat or in a PR comment; no code before that
  → /speckit-implement          contract, tests and code: one commit in the same PR, until CI is green
  → /speckit-converge           compares the code with the spec
  → staff-reviewer              looks for everything else; for a risky task CodeRabbit too
                                resolve their findings, then mark the PR ready
  ■ GATE 2: code                the owner reads the report and the diff, last
  → "merge" in the chat         the latest main is taken in, CI is green again, every box in tasks.md and the PR is ticked
  → rebase-merge                the PR sets the task to done; then its branch is deleted
```

Rules:

- **Never write production code for a feature before the owner has approved its spec.** If asked to, offer to write or update the spec first. The owner's explicit approval in the chat is enough; a PR comment that names the commit is possible too. When they approve in the chat, say which commit you take the approval for, and record in the PR description that the owner approved that commit in the chat, with the date. Never write an approval comment for them. After the approval, a change to an AC, the contract or the data model needs a new approval. Ticks in `tasks.md` and what `/speckit-converge` appends belong to the code and need none.
- **Every story runs these seven commands, in this order**: `/speckit-specify`, `/speckit-clarify`, `/speckit-plan`, `/speckit-tasks`, `/speckit-analyze`, then after gate 1 `/speckit-implement` and `/speckit-converge`. Run each one as a skill, and let it write its file or the code: writing them by hand and calling the command afterwards does not count. `/speckit-clarify` ends by itself when it has nothing to ask. Corrections after a command has run, for its findings, a review or the owner, are edited directly. If `/speckit-converge` appends items, run `/speckit-implement` for them and then `/speckit-converge` again. If you want to leave a command out, stop and ask the owner first. A brief for another session or agent names the commands it has to run. The PR says which ones ran. This holds for every story whose `spec.md` was not on GitHub yet when TASK-047 was merged.
- **A story stands on its own.** Merged alone, it leaves CI green and can be checked with one command or request. A user story is a slice from the API to the database, not a technical layer.
- **Independent tasks may run in parallel**, without a fixed limit. Two tasks are independent when neither needs something of the other that is not on `main` yet (the "Needs" column), and they don't change the same tables, endpoints or module. Give each its own branch and worktree. If two turn out to affect each other, stop one, say so, and continue after the other is merged. Bring a branch up to date by rebasing it onto `main`; if that changes nothing in the spec, the owner's approval stays valid.
- **Spec Kit numbers.** `/speckit-specify` takes the next number from `specs/`, which is not the number of the task. Always set `SPECIFY_FEATURE_DIRECTORY=specs/NNN-short-name` first, for every `/speckit-*` command and again in a new session or worktree: without it, a command may stop or load another story. The specs of tasks 006 to 013 are written from the old documents in `specs/002-user-auth/`; [its task file](specs/002-user-auth/tasks.md) says which part belongs to which task.
- **Keep a story small:** one kind of user, one result, about 3 to 7 ACs, and about 30 changed files or 800 added lines of code and tests. Documents, lock files, generated code and pure renames don't count. If it will be larger, or the owner wants to review it halfway, propose a split into two tasks before writing code. If it turns out too large while you build it, stop and say so: what stands on its own stays, and the remaining ACs move to a new task with new codes and are deleted from this `spec.md`. CodeRabbit refuses a PR with more than 100 files.
- **Technical work is a story too** when it changes behaviour or architecture (a service split, the outbox, a benchmark): write its spec and ACs from the operator's or developer's side, and show that result instead of an API slice. A story brings the small setup it needs; setup too large for that is a technical story of its own.
- **Bugs, chores and documents** are tasks without a spec, on a `feature/NNN` branch like any other. A task of kind `bug`, committed as `fix(NNN): …`, restores what a merged spec already requires (an AC, a requirement, an edge case or an NFR) or stops a plain error such as an unexpected 500, now or as soon as a planned task uses the code, with a test that fails without it. New or changed behaviour is a new story; if it replaces an older AC, mark that AC as superseded in its spec and remove its test in the same PR. A chore changes neither behaviour nor architecture. These tasks skip gate 1, follow the same size guide, and go through gate 2 without `/speckit-converge`, which would compare them with the wrong spec.
- **When you or the owner find a bug**, follow [the rules in docs/tasks.md](docs/tasks.md#when-you-find-a-bug). In code that is not on `main` yet, fix it in the branch that brings it, security holes too, but only if that is the branch you are working on; tell the owner about any other, and about a security hole that would reach `main` unfixed. On `main`, first ask whether someone could use it to attack the system: if so, or if you are not sure, tell the owner in the chat only and write nothing about it on GitHub, because the repository is public. Don't fix any other bug on `main` inside the current task: unless the owner wants the fix right away, look for an existing issue, otherwise open one with `gh issue create --label bug` and the headings of the bug form, without asking, and give the owner the link. Start the fix when the owner asks for it. If it blocks the current task, stop and say so.
- **An agent reviews before the owner does.** Don't ask the owner to review a spec with open `/speckit-analyze` findings, or code before CI is green and the `staff-reviewer` findings are resolved. After changes the owner asked for, run `staff-reviewer` again unless they are trivial. CodeRabbit reviews only **risky tasks**: those that touch authentication, authorization, seat holds, orders or payments. It does not start by itself on this repository: ask the owner before posting `@coderabbitai review`. If it is not available for a day, the owner may merge without it, and the PR says so.
- **When the owner writes "merge" in the chat** about the PR of a task, that is their review of its last commit at that moment, and they ask you to merge it. This does not cover the release PR. Say which commit you take the review for; if it is not the one you last asked them to review, ask before you go on. Then work through these steps in order. If one fails, stop and tell the owner:
  1. For a story, tick what is left in its `tasks.md`: "Do 'Check it yourself' by hand", which the owner's "merge" confirms, and then the task itself. Fold this into the code commit. Any other open item is a reason to stop.
  2. If the branch is behind, take in the latest `main`. Push, and wait until CI is green. If the PR now differs from the reviewed commit by anything other than these ticks and what `main` brought, show the owner the difference and wait for a new "merge".
  3. Tick every box in the PR description. Next to the review, name the reviewed commit and the date, and the commit it is now if the ticks or a rebase replaced it. Tick `CHANGELOG.md` once every commit has a type listed in `release-please-config.json`. Tick a box that does not apply and say why. Never tick one that is not true: that is a reason to stop. If the owner merges a risky task without CodeRabbit because it was not available, tick the box and say so there.
  4. In the same description, turn links to the branch into links to a commit. If the approved spec commit was rebased, add which commit of the PR it is now.
  5. Merge with `gh pr merge <number> --rebase --match-head-commit <sha that CI checked>`. If `main` has moved in the meantime, go back to step 2.
  6. Check that the commits have arrived in the release PR, which release-please updates after each merge.
  7. Delete the branch on GitHub and locally, once GitHub shows the PR as merged and both copies point to its last commit. Locally that needs `git branch -D`, because the commits have new hashes on `main`. If an extra worktree has the branch checked out, detach it first. Switch the main checkout to the updated `main` instead, unless it has uncommitted changes: then ask the owner.
- **Write only the documents a story needs.** `spec.md`, `plan.md` and `tasks.md` are required, and `contracts/` when the API or events change. Skip `research.md`, `data-model.md` and `quickstart.md`, even though `/speckit-plan` offers them, unless they say something that the phase design, an ADR or the plan does not. `/speckit-specify` also writes `checklists/requirements.md`: use it to check the spec, then delete it before the commit.
- **Behaviour change = spec change first.** Update `spec.md` (and the contracts) before changing code.
- **Contracts first:** add or change endpoints in OpenAPI and events in AsyncAPI before implementing them. Generate types and clients; don't hand-write them.
- `NNN` is the three-digit number of the task: one higher than the highest in `docs/tasks.md` on the latest `origin/main` and in the `feature/*` branches on GitHub, never the next one in `specs/`. A task that has no row yet adds it in its first commit.
- Keep the phase order from the roadmap. The first separate service arrives in Phase 4 and the monolith is split in Phase 5, not before. Keep the UI minimal.

### Spec Kit commands

The workflow runs on [GitHub Spec Kit](https://github.com/github/spec-kit). Its skills live in `.claude/skills/speckit-*/`, and its templates and scripts in `.specify/`.

| Command                          | Does                                                                                  |
| -------------------------------- | ------------------------------------------------------------------------------------- |
| `/speckit-specify <description>` | Creates `specs/NNN-feature-name/spec.md` (what & why, acceptance scenarios).          |
| `/speckit-clarify`               | Asks targeted questions to remove ambiguity; updates the spec.                        |
| `/speckit-plan [notes]`          | Writes `plan.md` (+ research, data model, contracts) and runs the Constitution Check. |
| `/speckit-checklist`             | Optional: requirement-quality checklist for the spec.                                 |
| `/speckit-tasks`                 | Writes `tasks.md`: the story's one task, with its tests and work items.               |
| `/speckit-analyze`               | Read-only consistency report across spec, plan, tasks and constitution.               |
| `/speckit-implement`             | Executes the tasks.                                                                   |
| `/speckit-converge`              | Compares the code with the spec and appends any remaining work as tasks.              |
| `/speckit-constitution`          | Amends `.specify/memory/constitution.md` (only through the amendment process).        |

StagePass rules on top of Spec Kit:

- **Branches are manual.** The Spec Kit git extension is not installed. Create `feature/NNN` yourself, with the number of the task, before `/speckit-specify`.
- **AC codes.** Spec Kit's acceptance scenarios must carry codes: feature `007` → story `US-07` → ACs `AC-07.1`, `AC-07.2`, …. Existing codes are never renumbered.
- **Paths.** Shared contracts live in `packages/contracts/openapi.yaml` and `packages/contracts/asyncapi.yaml`. When `/speckit-plan` writes `specs/NNN-*/contracts/`, that copy is the proposal the owner approves with the spec. The same changes land in the shared files with the code, as the first change after the approval. Add only this story's endpoints and events: CI checks the running API against the shared files, so they must never list endpoints that don't exist yet. ADRs go in `docs/adr/NNNN-title.md`.
- **One story, not phases.** "Phase" means a roadmap phase only. A `spec.md` has exactly one story and its `tasks.md` is the checklist of exactly one task, `TASK-NNN`; a story is a result someone can check, not a file to edit. The templates in `.specify/templates/overrides/` win over the several stories, the "Phase" structure and the per-file `T001` tasks that the `speckit-*` skills describe. `/speckit-converge` may append a `## Convergence` section to it. In `/speckit-analyze`, map requirements to the items of the checklist, not to the task itself. Spec `001` is older and holds several stories.
- **Reporting.** Name a task by its title, with its number behind it, when reporting progress or proposing what comes next: "Register an account (TASK-007)". Its status is in `docs/tasks.md`.
- **Implementation pace.** `/speckit-implement` does one story and stops for review. It leaves "Do 'Check it yourself' by hand" and the task itself unticked: the owner's "merge" confirms them. Another story may start before this one is merged only if the two are independent.
- **Commits and pushes.** Once the owner has approved the spec (gate 1), commit and push to that task's branch without asking. Before the approval, and on every other branch, commit and push only when asked. Never merge unless asked; "merge" from the owner also covers what the steps above need: pushing to the branch of that PR, ticking the boxes and deleting the branch.
- **Upgrading Spec Kit.** Run `uv tool install --force specify-cli`, then `specify init --here --force --integration claude --script ps`. Check the diff of `.specify/memory/constitution.md` and the templates afterwards. Our spec and tasks templates live in `.specify/templates/overrides/`; port any upstream change to them by hand.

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

- Every acceptance criterion that is not marked as superseded has at least one test, and the test name contains the AC code, e.g. `it('AC-07.2: only one of 100 concurrent holds succeeds', …)`.
- All AC tests must be green before merge. Writing tests before or after the code is fine. **Test-first is recommended** for concurrency and saga behaviour.
- Use Testcontainers for integration tests against real Postgres / Redis / Kafka. Don't mock the database in concurrency tests.

## Definition of Ready (before implementation starts)

- The story has acceptance criteria with AC codes.
- New or changed endpoints and events are designed in the feature's `contracts/`.
- No open questions remain in `spec.md`.
- The findings of `/speckit-analyze` are resolved.
- The owner has approved `spec.md`, `plan.md` and `tasks.md`, in the chat or in a PR comment, and the PR names the approved commit.

## Definition of Done

- Every AC that is not superseded has a test, and all tests pass.
- CI is green, including lint, format check, typecheck, tests and the contract check.
- Docs and ADRs are updated (an ADR is required for any architectural decision or constitution change).
- The PR has been reviewed by the `staff-reviewer` agent, for a risky task also by CodeRabbit, and then by the owner.
- `CHANGELOG.md` is updated (via Conventional Commits / release-please).

## Conventions

- **Architecture:** always build code cleanly and modularly, with proper architecture and separation of concerns. Never just bolt on a feature because it was asked for. If there is no easy way to build it naturally, and a refactor would make the whole thing clean, stop before you start the work and say so.
- **Code style:** follow [docs/coding-standards.md](docs/coding-standards.md) for every line of code you write or generate. Its rule IDs (e.g. `TS-ASYNC-001`) can be cited in reviews. ESLint and Prettier configs arrive in Phase 0. Until then, apply the rules by hand.
- **Branches:** always `feature/NNN`, with the number of the task (`TASK-007` → `feature/007`). The kind of work shows in the commit type, not in the branch name.
- **Commits:** Conventional Commits; reference AC codes where relevant, e.g. `feat(booking): release expired holds (AC-07.3)`.
- **Commit size:** a branch has at most two commits, the spec and then the contract, code and tests. Fold every correction into the commit it corrects, at its place, also after a push or a review; never stack a commit that fixes an earlier one. Check that the tree is what you intended, then push with `git push --force-with-lease=feature/NNN:<sha last seen>`, or give the owner that command if your settings do not allow it, and say in the PR what changed. Never force push `main`. PRs are rebase-merged, so these commits land on `main` as they are, with their messages ([ADR 0006](docs/adr/0006-one-story-per-feature.md)).
- **Secrets:** never commit them. Commit only `.env.example` with placeholder values.
- **Language:** all repository artifacts (code, specs, docs, commits) are written in English.
