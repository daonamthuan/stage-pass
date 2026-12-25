# ADR 0006: Small numbered tasks, reviewed at two gates

- **Status**: Accepted
- **Date**: 2026-12-23
- **Constitution**: 1.0.1 → 2.0.0 (MAJOR), Principles I and III and "Development Workflow and Quality Gates". 2.1.0 ends the exception that let feature `002` keep one spec for several tasks, and limits CodeRabbit to risky tasks. 2.1.1 (PATCH) lets the owner approve a spec in the chat. 2.1.2 (PATCH) replaces squash merging with rebase merging. 2.1.3 (PATCH) says where a bug waits until its fix starts
- **Amends**: [ADR 0003](0003-commit-granularity.md) (what the commits of a feature branch are, and how they are merged), and the passages on data models and state machines in [tech-stack.md](../../specs/tech-stack.md) and [mission.md](../../specs/mission.md)

## Context

So far one feature covered a large part of a roadmap phase. Feature `001` had 45 tasks and feature `002` had 52, with six user stories in one pull request of more than 130 files. That left no point at which a part could be reviewed:

- The contract listed every endpoint from the start, so the `test` and `contract` checks stayed red until the last story.
- An agent review was only worth running near the end, and the owner had nothing reviewed to look at before that.
- The pull request was too large to read in one sitting, and CodeRabbit refused it (its limit is 100 files).

Principle I also asked for the spec to be merged before the code, which means two pull requests per feature.

## Decision

### From phase to task

- **Every phase after Phase 0 starts with a short design**, `docs/design/phase-N.md`: the shared entities and their relations, the state machines, the decisions its stories share, and the ordered list of stories with what each one needs. `staff-reviewer` reads it first, then the owner approves it. Its stories then become tasks. It keeps stories that share data from being designed one by one. A story whose spec shows that the design is wrong changes the design in its own spec commit, so gate 1 approves both.
- **All work is a task with its own number.** [`docs/tasks.md`](../tasks.md) lists every task with its number, title, kind, phase, spec, what it needs, priority and status. `TASK-042` is done on the branch `feature/042` and delivered whole in one pull request, whatever kind of work it is. A task takes the number after the highest one in the list on the latest `main` and in the `feature/*` branches, because a branch can hold a row that is not on `main` yet. A number is never reused.
- **A story is a task with a spec.** The spec holds exactly that one story and takes the number of its task: `TASK-042` has the folder `specs/042-create-event/`, the story `US-42` and the criteria `AC-42.x`. The `tasks.md` in that folder is the checklist of the task: its items have no number, branch or pull request of their own.
- **Tasks that do not affect each other may run in parallel**, without a fixed limit. Two tasks are independent when neither needs something of the other that is not on `main` yet, and they do not change the same tables, endpoints or module. Every parallel task has its own branch and worktree. If two turn out to affect each other, one waits until the other is merged. Before it merges, a branch takes in the latest `main` and CI runs again, because two branches that are green alone can fail together.
- **A story stands on its own.** Merged alone, it leaves CI green, adds only its own endpoints and events to the shared contracts, and can be checked with one command or request. A user story is a slice from the API to the database, not a technical layer.
- **A story is small**: about 3 to 7 ACs, and about 30 changed files or 800 added lines of code and tests. Documents, lock files, generated code and pure renames do not count. A story that will be larger, or that someone wants to review halfway, is split before any code. If it turns out too large while it is being built, the work stops: what already stands on its own stays, and the remaining ACs move to a new task with new codes. They are deleted from the old `spec.md`, and their old codes are never used again.
- **Technical work that changes behaviour or architecture is a story too**, for example a service split, the outbox or a benchmark. It has a spec and ACs, written from the operator's or developer's side ("no order event is lost when a service restarts"), and shows that result instead of an API slice. A story brings the small setup it needs; setup too large for that is a technical story of its own.
- **A bug, a chore or a document is a task without a spec.** A task of kind `bug` restores what a merged spec already requires (an AC, a requirement, an edge case or an NFR) or stops a plain error such as an unexpected 500, now or as soon as a planned task uses the code, with a test that fails without it. New or changed behaviour is a new story. If it replaces an older AC, that AC is marked as superseded in its spec and its test is removed in the same pull request. A chore changes neither behaviour nor architecture. These tasks skip gate 1 and follow the same size guide. They go through gate 2 without `/speckit-converge`, which would compare them with the spec of the last story worked on.
- **A bug on `main` is a GitHub issue until its fix starts**, and then a task with the next number. So it can be written down the moment it is found, without a branch or a pull request for its row. A fix that starts right away needs no issue. What could be a security hole never goes into an issue, because the repository is public: it is reported to the owner only. [`docs/tasks.md`](../tasks.md#when-you-find-a-bug) says what to do with each kind of bug.

### Two gates, an agent before the owner

| Gate                          | An agent first                                                                                                                                                | Then the owner                                                                         |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| **1. Spec**, before any code  | `/speckit-analyze`; its findings are resolved                                                                                                                 | Reads the spec, then approves it in the chat or in a comment on the draft pull request |
| **2. Code**, once CI is green | `/speckit-converge` compares the code with the spec, `staff-reviewer` looks for everything else; for a risky task CodeRabbit too. Their findings are resolved | Reads the report and the diff, then writes "merge" in the chat                         |

- **The owner's explicit approval in the chat with the agent is enough for gate 1.** A comment on the pull request that names the commit is possible too, but not required. For an approval in the chat, the agent says which commit it takes the approval for, and records in the pull request description that the owner approved that commit in the chat, with the date. It never writes an approval comment in the owner's name.
- The spec and the code share one pull request. It stays a draft until CI is green and the agents' findings are resolved. Leaving draft tells the owner that it is their turn.
- **A branch has at most two commits**: the spec, and then the contract, code and tests. A correction, whether the owner or a review asked for it, is folded into the commit it corrects, at that commit's place, also after a push. A new commit is only for a new part of the work.
- **Pull requests are rebase-merged**: the commits of the branch land on `main` one by one, as they were reviewed. `main` and the changelog keep their messages, not the title of the pull request, so the messages have to be right before the merge.
- **"Merge" from the owner in the chat is their review at gate 2**, for the last commit of the pull request at that moment. It also confirms the last item in the `tasks.md` of a story, "Do 'Check it yourself' by hand". The agent ticks what is left there and every box in the description, merges, and deletes the branch on GitHub and locally. If the pull request changes after the review by more than these ticks and what `main` brought, it needs a new "merge". A box that is not true stops the merge. The box for `CHANGELOG.md` is ticked before the merge, although release-please runs after it: what decides the changelog is the type of each commit, and that can be checked before. The agent looks at the release pull request afterwards.
- A change to an AC, the contract or the data model needs a new approval, because the spec commit the owner approved is then replaced. Ticking items in `tasks.md` and what `/speckit-converge` appends to it do not, and belong to the code commit.
- Approving the spec also lets the agent commit and push to that task's branch without asking again. It never covers a merge or any other branch. Rewriting a pushed commit needs `git push --force-with-lease=feature/NNN:<sha last seen>`. If the agent's settings do not allow that, it gives the owner the command. `main` is never force pushed. After a rewrite, the agent says in the pull request what changed.
- **CodeRabbit reviews only risky tasks**: those that touch authentication, authorization, seat holds, orders or payments. Its role overlaps with `staff-reviewer`, but it is a different tool from another maker, and there a second look is worth the wait: it has to be asked for each time and allows one free review per hour. If it refuses or is not available for a day, the owner may merge without it, and the pull request says so.

### Only the documents a story needs

`spec.md`, `plan.md` and `tasks.md` are required. `contracts/` is required when the API or the events change. `research.md`, `data-model.md` and `quickstart.md` are written only when they say something the phase design, an ADR or the plan does not.

### Feature 002

Its code is finished on the branch `feature/002-impl` (pull request #16, closed), but both the code and its documents are too large to review at once. They are delivered again as tasks 006 to 013:

- **Each story gets its own small spec**, with the number of its task, like every other story. It is written from the documents in `specs/002-user-auth/` and from what changed in them on `feature/002-impl`. [The old task file](../../specs/002-user-auth/tasks.md) says which part belongs to which task.
- **Its criteria get new codes**: `AC-02.1` becomes `AC-07.1`. Codes are never renumbered otherwise. Here it breaks no link between a criterion and its test, because no test of feature `002` is on `main`. Each new spec names the old code of every criterion.
- **The owner approves each of these specs at gate 1**, also the parts that were approved with the old documents.
- There is no groundwork task. Each task brings only the setup, tables and endpoints it needs, so CI is green every time.
- The code is taken from `feature/002-impl` and not written again.
- `specs/002-user-auth/` stays as the source until tasks 006 to 013 are done. TASK-015 then checks that every criterion, requirement, edge case and success criterion of the old spec has a place in a new one, moves what ADRs 0004 and 0005 still need from the old research into them, replaces every reference to the folder, and deletes the folder and the branch.

## Consequences

- Every story gives CI a chance to be green and a reviewer something complete to read. A wrong direction shows at gate 1, before there is code.
- The owner judges twice per story, and reads less each time. Before the spec is approved, and on tasks without a spec, an agent still asks before each commit and push.
- A pull request always shows clean commits, but not what a correction changed. GitHub's **Compare** link next to a force push shows that.
- `main` gets two commits per story, the spec and the code, and the changelog one entry for each. A task without a spec gets one. The merge gives the commits new hashes, so an approval names the commit of the pull request, not the one on `main`. GitHub shows the pull request on the page of each commit and keeps its last commits after the branch is deleted. It does not promise to keep a commit that a rebase replaced, so the pull request also names the commit that the approved one became.
- `main` can hold part of a larger capability, so a release waits until the phase is complete.
- GitHub now requires the five CI checks, on a branch that is up to date with `main`, before anything merges. A bot opens the release pull request, so its CI starts only after the owner approves the run there.
- Gate 1 depends on discipline: GitHub does not stop code from being pushed before the approval. An approval in the chat cannot be seen on GitHub either. The record in the pull request is the agent's word for it, and the owner can check it there at gate 2.
- CodeRabbit has to be asked with `@coderabbitai review` while the repository has fewer than 10 stars.
- The size guide comes from feature `002`: without documents, its four story commits had 6 to 18 files and 234 to 845 added lines, and two of them held two stories. The groundwork before them added about 2,700 more lines, which the tasks now share. Review it once feature `002` is delivered.

## Alternatives considered

- **Keep the spec in its own pull request**: a clearer gate, because the spec is on `main` before the code, but two pull requests per story.
- **Approval only in a pull request comment**: the approval stands on GitHub in the owner's own words, and this ADR first asked for it. But the owner reads and answers in the chat, so they would have to approve twice.
- **Squash merging**, the rule up to constitution 2.1.1: one commit and one changelog entry per story, but the approved spec and the code can no longer be told apart on `main`.
- **One spec with several stories, one task each**: it leaves open which task owns the spec, the contract and the shared setup. For feature `002` it would also need an exception in every rule and tool that expects one spec per task.
- **Separate numbers for features, fixes and chores**: the branch name alone would not say which task it belongs to.
- **A code of its own for bugs, such as `BUG-042`**: the kind in the list and `fix(042)` in the commit already show it, and the code would have to change when a bug turns out to be a story.
- **One story at a time**: no conflicts, but independent stories would wait for each other's reviews without a reason.
- **No phase design, only stories**: less writing, but events, seats, holds and orders share data and states, so designing them one by one invites rework.
- **Sprints, briefs and per-file tasks**: made for a team. One owner gets the same overview from `docs/tasks.md`.
