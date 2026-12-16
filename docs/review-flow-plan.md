# Plan: Streamline the review flow

- **Status**: Proposed, not applied. Revised on 2026-12-16 after a check against the CI runs and the comments on pull requests #14 and #15 (section 3, points 8–16)
- **Date**: 2026-12-16
- **Branch**: `chore/review-flow`, cut from `main`, merged before feature `002` is implemented
- **Constitution**: 1.0.1 → 1.1.0 (MINOR), Development Workflow and Quality Gates (needs ADR 0006)

## 1. Goal

Each review question has exactly one owner, so no finding is raised or triaged twice and no agent repeats work that CI already does. Overlap stays only where it is automatic and costs no one's time.

## 2. What the current flow costs (evidence)

| Observation                                                                                                                                                                                                                                                                                                                                                                                                                                              | Source                                                                                                                                                                                            |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The staff reviewer ran three times on feature 001, and each run re-read about 100 files. The first report had one Warning (R001, fixed) and 8 Suggestions. The second and third had 4 Suggestions each, and only 2 of each were new: the others were Deferred findings carried forward under new IDs (R002 → R012 → R016, R007 → R013 → R017), which the team triaged again.                                                                             | `specs/001-monorepo-foundation/reviews/*.md`; agent Step 2 ("Carry Deferred and Open findings forward")                                                                                           |
| The agent's description says "use proactively after /speckit-implement or /speckit-converge", which invites a run after every implement step.                                                                                                                                                                                                                                                                                                            | `.claude/agents/staff-reviewer.md`, front matter                                                                                                                                                  |
| CI runs on pull requests and on pushes to `main`, not on pushes to a branch without a pull request. On 001, all three staff reviews looked at commits that CI had not run on, and they skipped their own checks because 001 changed the check tooling. On a product feature the agent would run lint, format, typecheck and test locally on every review, which repeats CI's five gates and needs a long safety procedure (snapshots before and after).  | `.github/workflows/ci.yml` (`on:`, AC-01.10); review headers; agent Step 5                                                                                                                        |
| CodeRabbit raised R015 again (Major) after the team had marked it Deferred. It added a fact the note had missed (the pool is shared by all database work), so the deferral was reversed and the fix got an integration test. The repeat was worth it because it brought something new; nothing says how a repeat that brings nothing new is handled.                                                                                                     | `review-20261212-232141.md`, Resolution R015                                                                                                                                                      |
| CodeRabbit runs ESLint with the repository's own `eslint.config.mjs`, the same config as the CI `lint` gate. None of its 8 comments on PR #14 repeated an ESLint error, so this is a second owner, not measured noise.                                                                                                                                                                                                                                   | CodeRabbit docs, ESLint tool page; PR #14                                                                                                                                                         |
| CodeRabbit reviews draft pull requests (`drafts: true`, default `false`) and every push, so a draft would get comments on work in progress.                                                                                                                                                                                                                                                                                                              | `.coderabbit.yaml`                                                                                                                                                                                |
| "Every AC has a test named with its code" is judged by three LLM steps (converge, staff reviewer, CodeRabbit) and checked by no deterministic step.                                                                                                                                                                                                                                                                                                      | Converge Step 3 (constitution obligations); agent Step 4; `.coderabbit.yaml` tests instruction; `tests/repo`                                                                                      |
| CodeRabbit reviews spec files too. Its `specs/**` instruction checks Given/When/Then, AC codes and contradictions with the constitution, which `/speckit-analyze` already checks before any code is written. On the 002 docs pull request (PR #15) it made no comment of that kind, but 13 on the content of the spec, plan, tasks, research and quickstart, 2 of them Major, after analyze had run.                                                     | `.coderabbit.yaml` `specs/**`; analyze passes D (constitution) and E (coverage); PR #15                                                                                                           |
| The implementation is compared with the contract twice: by the staff reviewer (pass 6, "API shapes or status codes that differ from `contracts/`") and by the CI `contract` gate, which runs Schemathesis for status codes, content types, response schemas and headers.                                                                                                                                                                                 | Agent Step 4 pass 6; ADR 0001; `scripts/contract-check.mjs`                                                                                                                                       |
| The contract is compared with the spec twice: by CodeRabbit ("endpoints or events that the feature's spec does not describe") and by the staff reviewer (pass 6).                                                                                                                                                                                                                                                                                        | `.coderabbit.yaml` `packages/contracts/**`; agent Step 4 pass 6                                                                                                                                   |
| Scope creep and plan deviations in code are checked twice: by converge (gap types `unrequested` and `contradicts`) and by the staff reviewer (pass 6).                                                                                                                                                                                                                                                                                                   | Converge Step 4; agent Step 4 pass 6                                                                                                                                                              |
| Nothing is written down between analyze and implement: how analyze findings are fixed, how a fix is verified, how the task split is checked, and how the docs reach `main` (PR #4 did it for 001). The 002 docs pull request (PR #15) has been open and red since 2026-12-14 (section 9).                                                                                                                                                                | Constitution, Flow; `git log` (`5be7452`, PR #4); PR #15 checks                                                                                                                                   |
| The tasks template that Spec Kit installs says test tasks are optional, and so does the `/speckit-tasks` skill, while principle III requires a test for every AC. What makes `/speckit-tasks` write a test task for each AC is the AC → test map that the 001 and 002 plans both contain, but no rule asks for that map. No deterministic step checks that every AC in `spec.md` has a test task. A one-off check on 002 found all 27 ACs in `tasks.md`. | `.specify/templates/tasks-template.md` line 12; `.claude/skills/speckit-tasks/SKILL.md` line 147; constitution, principle III; "AC → test map" in `specs/001-*/plan.md` and `specs/002-*/plan.md` |

## 3. Corrections to the first proposal

The first proposal was checked twice. The first check, against the repository and CodeRabbit's documentation, changed seven points:

1. **markdownlint and yamllint stay on.** With the assertive profile, CodeRabbit already ignores the rules that would fight Prettier (MD013 line length, whitespace, `line-length`, `indentation`, `document-start`). CI runs neither tool, so they are not duplicates.
2. **Deferred findings cannot be suppressed by ID.** CodeRabbit documents no such key or command. The documented ways are to reply to the thread with `@coderabbitai` and the reason (which can create a learning) and to resolve the thread. A path instruction that points CodeRabbit to the Resolution tables is kept, but as an experiment (section 7).
3. **Draft to ready.** The docs do not confirm that marking a draft ready starts an automatic review. Pull requests are therefore opened ready (the staff review has already run), or `@coderabbitai review` is posted when a draft becomes ready. Point 8 makes the second way the rule for feature pull requests.
4. **The Definition of Done is guarded by a test.** Repository check AC-01.22 (`tests/repo/templates.check.ts`) reads the DoD bullets from the constitution and requires each one, word for word, in the pull request template. Both files change in the same commit.
5. **AC coverage needs a deterministic owner.** Removing the check from the staff reviewer leaves it to converge, which judges it. A repository check in CI is the real fix, but it is new tooling and needs a spec first (section 6, Phase 2). Point 15 adds a command for the meantime.
6. **CodeRabbit reviews specs and contracts, not only code.** The first proposal treated it as a code reviewer. Its spec and contract instructions overlap `/speckit-analyze`, converge, the staff reviewer and the CI `contract` gate. Section 4.4 gives each of these checks one owner.
7. **The docs stage was missing.** The first proposal went straight from analyze to implement. Section 4.5 adds how analyze findings are fixed and verified, how the task split is checked, and the docs pull request that merges the spec before any code (principle I).

The second check, against the CI runs and the comments on pull requests #14 and #15, changed nine more:

8. **CI runs before the staff review.** CI does not run on a branch push, so a feature pull request is opened as a draft after converge. CI runs on it, CodeRabbit does not (`drafts: false`), and the staff review starts when CI is green (4.1).
9. **The contract gate fails for another reason.** PR #15 fails on a Schemathesis crash that depends on the contract, not on 404s from endpoints that are not built yet. The tooling is fixed first, and option A alone would not fix it (section 9).
10. **The staff reviewer found a Warning, and repeats its own deferrals.** Its first run on 001 found R001, so one run is worth its cost. Four of the eight findings of its later runs were Deferred findings under new IDs; the agent now lists them only by their original ID (section 5).
11. **R015 shows a useful repeat.** The experimental instruction said "unless this pull request changes the code it concerns", which is always true on a feature pull request, and it would have suppressed R015 if it worked. It now asks for something new instead, as the staff reviewer's own rule does (section 5).
12. **CodeRabbit keeps reviewing the content of specs.** Only its spec-form instruction goes. ESLint is turned off for single ownership, not because it was noisy, and two measures that were already 0 are dropped (section 7).
13. **Tiers follow the area touched, not the branch prefix.** A fix without a behaviour change can still touch a race in seat holds (4.2).
14. **The constitution changes are complete.** The Flow includes the docs pull request, the Definition of Ready says "merged", the PR template gets a Definition of Ready section, and the Definition of Done bullet says which finding states block a merge (section 5, commit 2).
15. **Self-review runs two commands.** One checks that every AC has a test named with its code, until Phase 2 moves this to CI; the other checks that every task in `tasks.md` is done, including the ones converge appended (4.6).
16. **The review flow gets its own document.** `docs/review-flow.md` holds sections 4.1–4.6; CLAUDE.md links to it and keeps only the rules every session needs (section 5, commit 1).

## 4. Target flow

### 4.1 Who answers which question

| #   | Step                          | When                                                                                   | Question it owns                                                                                                                                                                                                                                                    | How                                                                                                                                       | Why it stays                                                                                                                                                  |
| --- | ----------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Constitution Check            | Inside `/speckit-plan`                                                                 | Does the design break a principle?                                                                                                                                                                                                                                  | Table in `plan.md`; deviations go to Complexity Tracking                                                                                  | Built into the plan command, so free; design errors are cheapest before code                                                                                  |
| 2   | `/speckit-checklist <domain>` | After `/speckit-clarify`, before tasks                                                 | Is the spec complete in one risky area?                                                                                                                                                                                                                             | Generates `checklists/<domain>.md`; the author ticks it and fixes the spec                                                                | A gap in the spec becomes a missing AC and test that no code review can see. Tier A only                                                                      |
| 3   | `/speckit-analyze`            | After `/speckit-tasks`, before implement                                               | Is the spec well formed (Given/When/Then, AC codes, no conflict with the constitution)? Do spec, plan and tasks agree? Does every AC have a task?                                                                                                                   | Read-only report                                                                                                                          | Only owner of AC → task; reads a few markdown files                                                                                                           |
| 3a  | Docs pull request             | After analyze is clean, before implement                                               | Is the feature Ready (Definition of Ready)?                                                                                                                                                                                                                         | Opened ready; CI and CodeRabbit run as on any PR; the author ticks the Definition of Ready; squash-merged to `main` (4.5)                 | Principle I: the spec is merged before production code. CodeRabbit reads the content of the docs: on PR #15 it found 13 issues after analyze, 2 of them Major |
| 4   | `/speckit-converge`           | After implement, before the draft pull request                                         | Is everything in the spec built? Is there code that no requirement asks for, or that contradicts the plan?                                                                                                                                                          | Appends missing work to `tasks.md`                                                                                                        | Only owner of requirement coverage, scope creep and plan deviations                                                                                           |
| 5   | CI (five gates)               | Every pull request, drafts included, and every push to `main`                          | Does it lint, format, typecheck and pass tests (Testcontainers)? Does the running API match `openapi.yaml` (Schemathesis)?                                                                                                                                          | GitHub Actions; required checks on `main`. A feature pull request is opened as a draft after converge, so CI runs before the staff review | Deterministic, and the only step that blocks a merge                                                                                                          |
| 6   | Staff reviewer agent          | Once, when CI is green on the draft pull request                                       | Is the code correct and safe beyond what the diff shows (races, locks, transactions, authorization)?                                                                                                                                                                | Reads whole files and their callers; writes a report; the team adds a Resolution table                                                    | Only reviewer with whole-file context; the Resolution table is the single triage record                                                                       |
| 7   | CodeRabbit                    | When the pull request is marked ready (post `@coderabbitai review`), then on each push | A second opinion on the diff, plus scanners CI lacks (gitleaks, semgrep, OSV, actionlint, prismaLint). The questions that need the diff: does a contract change break clients or add what the spec does not describe? Was an AC code renumbered, reused or removed? | PR comments                                                                                                                               | Independent view; its scanners exist nowhere else; verifies fixes for Warnings on later pushes                                                                |
| 8   | Self-review                   | Before merge                                                                           | Is the Definition of Done met? Does every AC have a test named with its code? Is every task done?                                                                                                                                                                   | Tick the PR template; run the commands in 4.6                                                                                             | A few minutes; summarises steps 1–7, reviews nothing again                                                                                                    |

### 4.2 Risk tiers

| Tier | Applies to                                                                                                           | Steps                                                             |
| ---- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| A    | A feature whose spec touches seat holds, orders, payments, authentication, Prisma migrations or `packages/contracts` | 1 → 2 → 3 → 3a → 4 → 5 → 6 → 7 → 8                                |
| B    | Any other feature                                                                                                    | 1 → 3 → 3a → 4 → 5 → 6 → 7 → 8                                    |
| C    | `fix/NNN` without a behaviour change, `chore/*`, documentation                                                       | 5 → 7 → 8, or 5 → 6 → 7 → 8 when the change touches a Tier A area |

A feature's tier is decided after `/speckit-specify`, from the areas the spec touches, and written in the header of `spec.md` (for example `**Risk tier**: A (authentication)`). It is checked again after `/speckit-plan`, because a migration or a contract change in the design makes it Tier A. A fix or a chore adds the staff review when it changes a file in a Tier A area, whatever its branch prefix. A `fix/NNN` that changes behaviour starts with a spec change (constitution, principle I) and takes the tier of the code it touches. A pull request without step 6 is opened ready.

### 4.3 When a step runs again

- **Staff reviewer**: again only if its last report has a Blocker, or a new user story was added after it. The second run is a re-review: it checks the earlier Blockers and Warnings and the diff since the head commit recorded in the last report. Warnings are fixed, noted in the Resolution table and confirmed by CodeRabbit on the next push, without another agent run.
- **Analyze**: again after every fix to `spec.md`, `plan.md` or `tasks.md`, until it reports no CRITICAL and no HIGH finding (4.5), including a spec change during implementation. CodeRabbit no longer checks the spec's form, so analyze must see the final version.
- **Converge**: again only if its last run appended CRITICAL or HIGH tasks. Every task it appends is done before the draft pull request, or checked off, struck through and given a reason (4.6).
- **CodeRabbit**: automatic on each push once the pull request is ready. A comment about a finding the Resolution table already marks Deferred, Won't fix or Disputed gets a reply with the reason and a link to the row, and the thread is resolved. If the comment changes the team's decision (as with R015), the Resolution row is updated.

### 4.4 Overlaps and their owners

Every check that more than one step makes today, the single owner after this plan, and what the other steps drop.

| Check                                                                                 | Made today by                                                       | Owner after                                          | Dropped by the others                                                                                                                      |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Lint                                                                                  | CI `lint`, CodeRabbit ESLint                                        | CI                                                   | CodeRabbit ESLint turned off                                                                                                               |
| Format, typecheck, tests                                                              | CI, staff reviewer (local runs)                                     | CI, which now runs before the staff review           | Staff reviewer Step 5                                                                                                                      |
| Every AC has a test named with its code                                               | Converge, staff reviewer (pass 4), CodeRabbit (tests instruction)   | The self-review command (4.6); a CI check in Phase 2 | Staff reviewer pass 4 item; CodeRabbit "Test names carry their AC code". Converge may still report a missing test, but the command decides |
| The spec is well formed: Given/When/Then, AC codes, no conflict with the constitution | Analyze, CodeRabbit (`specs/**`)                                    | Analyze                                              | CodeRabbit's form instruction. It keeps only what needs the diff (AC codes renumbered, reused or removed) and still reviews the content    |
| The running API matches the contract (status codes, response shapes)                  | CI `contract` gate, staff reviewer (pass 6)                         | CI `contract` gate                                   | Staff reviewer pass 6                                                                                                                      |
| A contract change matches the spec and breaks no client                               | CodeRabbit (`packages/contracts/**`), staff reviewer (pass 6)       | CodeRabbit (it sees the contract diff)               | Staff reviewer pass 6                                                                                                                      |
| Scope creep and plan deviations in code                                               | Converge (`unrequested`, `contradicts`), staff reviewer (pass 6)    | Converge                                             | Staff reviewer pass 6, removed as a whole                                                                                                  |
| Triage of a finding                                                                   | Resolution table, CodeRabbit threads, the staff reviewer's next run | Resolution table                                     | CodeRabbit threads get a reply and are resolved (4.3); the staff reviewer lists a Deferred finding only by its original ID                 |

Kept on purpose, because a second look is worth its cost here:

| Check                                                 | Made by                                                                | Why both stay                                                                                                                                             |
| ----------------------------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Logic, security, concurrency and test quality in code | Staff reviewer, CodeRabbit                                             | Different models and different depth (whole files against the diff); R015 shows each catching what the other missed                                       |
| Content of the spec, plan and tasks                   | Analyze, CodeRabbit (docs pull request)                                | Analyze checks that the artifacts agree with each other; CodeRabbit reads them as a reviewer and found 13 issues on PR #15 after analyze, 2 of them Major |
| Constitution compliance of code                       | Converge (CRITICAL), staff reviewer (Blocker), CodeRabbit (guidelines) | Principles III and IV are the product's core guarantees; such findings are rare, so the extra cost is small                                               |
| Ambiguity in the spec                                 | Analyze, checklist                                                     | The checklist runs only for Tier A and goes deeper in one domain than analyze's general pass                                                              |

### 4.5 Before implementation: fix, verify, merge the docs

**Fix at the source.** A finding is fixed in the artifact it belongs to, and every artifact after it is generated again. `tasks.md` is never patched to hide a problem in the spec.

| Analyze finding                                       | Fix with                                               | Then run again                                               |
| ----------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------ |
| Ambiguous or underspecified requirement               | `/speckit-clarify`                                     | `/speckit-plan` if the design changes, then `/speckit-tasks` |
| Duplicate or conflicting requirement, untestable AC   | Edit `spec.md`                                         | `/speckit-plan` if the design changes, then `/speckit-tasks` |
| Plan conflicts with a constitution principle          | `/speckit-plan` (or justify it in Complexity Tracking) | `/speckit-tasks`                                             |
| Missing task, task without a requirement, wrong order | `/speckit-tasks`                                       | —                                                            |
| Terminology drift                                     | Edit the file that drifts                              | —                                                            |

`/speckit-tasks` writes `tasks.md` again, so it runs again only before implementation starts. After that, missing work is appended by converge.

**Verify the fix.**

1. Ask analyze for remediation edits (its step 8) and read them before applying them; it never applies them itself.
2. Read the `git diff` of the changed artifacts: only the intended lines change, existing AC codes keep their numbers, a new AC takes the next free number, and a removed code is not reused.
3. Tier A: tick again the checklist items that the change touches.
4. Run `/speckit-analyze` again. Repeat until it reports no CRITICAL and no HIGH finding. MEDIUM and LOW findings may be accepted with a note in the docs pull request.

**Check the task split.**

- Analyze's coverage table shows 100%: every requirement has a task, and no task is unmapped.
- Every AC in `spec.md` appears in at least one task that writes a test (principle III). The tasks template and the `/speckit-tasks` skill both call tests optional; the AC → test map in `plan.md` is what makes `/speckit-tasks` write them. Analyze judges this only indirectly, so it is checked deterministically: with the command below until Phase 2, then in CI.
- By eye, because analyze does not check it well: each task does one thing and names its files; tasks are grouped by user story with a checkpoint, matching one commit per story (ADR 0003); the order is Setup → Foundational → stories, with contract tasks before the code that implements them; `[P]` marks only tasks that touch different files.

Interim command (Git Bash). It prints every AC of the feature that no task mentions, so an empty result passes:

```bash
d=specs/NNN-feature-name; n=NN
comm -23 <(grep -oE "AC-$n\.[0-9]+" "$d/spec.md" | sort -u) <(grep -oE "AC-$n\.[0-9]+" "$d/tasks.md" | sort -u)
```

It proves that each AC is mentioned in `tasks.md`, not that the task writes a test; the check by eye covers that until Phase 2.

**Merge the docs.** The docs pull request (`docs(NNN): add … spec, plan and tasks`, as PR #4 was for 001) carries the spec, plan, tasks, research, data model, ADRs and contracts, and `spec.md` records the risk tier (4.2). It is opened ready. CI and CodeRabbit run on it as on any pull request, and the author ticks the Definition of Ready, a new section of the PR template (section 5, commit 2). Implementation starts on `feature/NNN` once it is merged. The contract gate still needs a rule for contracts whose endpoints are not built yet (section 9).

### 4.6 Self-review checks

Before ticking the Definition of Done, run these from Git Bash, with `d` and `n` set as in 4.5. Each prints nothing when it passes.

```bash
# Every AC has a test whose name carries its code (until Phase 2 makes this a CI check)
comm -23 <(grep -oE "AC-$n\.[0-9]+" "$d/spec.md" | sort -u) \
  <(git grep -hoE "(it|test|describe)\(['\"\`]AC-$n\.[0-9]+" -- '*.spec.ts' '*.int-spec.ts' '*.e2e.ts' '*.check.ts' | grep -oE "AC-$n\.[0-9]+" | sort -u)

# Every task is done, including the ones converge appended
grep -n '^- \[ \]' "$d/tasks.md"
```

The first command looks only at test names (`it`, `test` or `describe` followed by the code), in the file types of TS-TEST-002. On 001 it prints only AC-01.16, which `verification.md` proves by hand; name such ACs in the pull request. A task dropped on purpose is checked off, struck through and given a reason. Then read the staff review's Resolution table: no finding Open and no Blocker Deferred (Definition of Done).

## 5. Changes by file

### Commit 1: `chore(review): give each review step one job`

**`.claude/agents/staff-reviewer.md`**

- Description: "Use once on a feature branch, after /speckit-converge, when CI is green on its draft pull request. Run again only to re-check Blockers." Remove "proactively".
- Hard rules: drop the permission to run type-check, lint and test scripts. Bash stays read-only git.
- Step 1: add re-review mode. If the latest report records a head commit that still exists, review `git diff <that head> HEAD` plus the files of earlier Blockers and Warnings. Fall back to a full review if the commit is gone or the merge base changed.
- Step 2: carry Deferred and Open findings forward only under `## Previously reported issues`, by their original ID. Raise one again as a finding only if the code it concerns changed or a new failure scenario applies.
- Step 4, pass 4 (Tests): remove "Acceptance scenarios in spec.md that have no corresponding test" (owned by the self-review command, 4.6). Keep the checks on assertion quality, mocks and edge cases.
- Step 4, pass 6 (Spec and architecture alignment): remove the whole pass. Converge owns scope creep and plan deviations, the CI `contract` gate owns the running API against the contract, and CodeRabbit owns contract changes (4.4). Constitution violations in code stay Blockers (Step 2). Remove the report's `## Spec and architecture notes` section.
- Step 5: replace with one line: do not run lint, format, type-check or test scripts; the caller starts the review once CI is green on the draft pull request.
- Step 6: drop the verdict cap for skipped checks. Keep the caps for unreviewed files and for a focus area.
- Step 7: add `**Head**: <sha>` to the report header; replace the checks part of Scope and the `## Checks run` section with "CI: not run by this review (green on the draft pull request, as the caller states)".
- Step 8: next step is "fix Blockers, then run a re-review; record Warnings in the Resolution table; then mark the pull request ready and post `@coderabbitai review`".

**`.coderabbit.yaml`**

- `reviews.auto_review.drafts: false`. Feature pull requests start as drafts so that CI runs first (4.1).
- `reviews.tools.eslint.enabled: false`, with a comment that the CI `lint` gate runs the same config.
- New path instruction (experiment) for `'**'`: findings already triaged are in the Resolution tables of `specs/*/reviews/*.md`. Do not raise again a finding marked Deferred, Won't fix or Disputed unless you can add a failure scenario or a fact that its note does not answer; if you do, name the row (for example R015) and say what is new.
- `specs/**` instruction: keep only what needs the diff, "AC codes are never renumbered or reused: report a changed or reused `AC-NN.M` code, and a removed AC whose tests remain". Drop the Given/When/Then and constitution checks, which analyze owns. CodeRabbit still reviews the content of these files.
- `**/{test,tests}/**` instruction: drop "Test names carry their acceptance-criterion code (AC-NN.M)", which the self-review command owns. Keep the rules on failing assertions and Testcontainers.
- Unchanged: the `packages/contracts/**` instruction (CodeRabbit owns contract changes), `profile: assertive`, `auto_incremental_review: true`, `auto_pause_after_reviewed_commits: 0`, markdownlint, yamllint and the other tools.

**`docs/review-flow.md`** (new): sections 4.1–4.6 of this plan, as the team's reference for the tiers, steps, re-run rules, owners, the docs stage and the self-review commands.

**`CLAUDE.md`**

- New short "Review flow" section: a link to `docs/review-flow.md`, plus the rules every session needs: record the risk tier in `spec.md`; after `/speckit-converge`, open the pull request as a draft; run the staff reviewer once CI is green; post `@coderabbitai review` when marking the pull request ready. The tables stay in `docs/review-flow.md`, because CLAUDE.md is loaded into every session and CodeRabbit reads it as a coding guideline.
- Spec Kit table: `/speckit-checklist` row says "Tier A features, one domain each".
- Spec Kit rules: `plan.md` has an AC → test map, one row per AC naming its test, which `/speckit-tasks` turns into test tasks.

### Commit 2: `docs(constitution): add the docs PR, converge and the staff review to the quality gates`

**`.specify/memory/constitution.md`** (1.0.1 → 1.1.0, Last Amended 2026-12-16)

- Flow: `/speckit-specify` → `/speckit-clarify` → `/speckit-plan` → `/speckit-tasks` → `/speckit-analyze` → docs PR → `/speckit-implement` → `/speckit-converge` → draft PR → staff review → review → merge.
- New bullet, **Review flow**: risk tiers, the steps each tier runs and the owner of each review check are defined in `docs/review-flow.md`.
- Definition of Ready: "`plan.md` and `tasks.md` exist" becomes "`spec.md`, `plan.md` and `tasks.md` are merged (the docs PR)", which the Flow now requires and CLAUDE.md already says. The item on contracts stays if option B is chosen (section 9) and is reworded if option A is.
- Definition of Done: "the PR has been self-reviewed and reviewed by CodeRabbit" becomes "the PR has been self-reviewed and reviewed by CodeRabbit, and if its risk tier calls for a staff review, that review's Resolution table marks no finding Open and no Blocker Deferred". It stays on one line, because AC-01.22 reads each bullet as one line.

**`.github/pull_request_template.md`**: the same DoD bullet, word for word (AC-01.22), and a `## Definition of Ready` section with the four DoR items, ticked on a docs pull request. AC-01.22 only requires the DoD items, so the new section is safe.

**`CLAUDE.md`**: the SDD flow, the Definition of Ready and the Definition of Done mirror the constitution.

**`docs/coding-standards.md`**: "Review, checked in self-review, the staff review and CodeRabbit review".

**`docs/adr/0006-review-flow.md`**: context (section 2), decision (sections 4 and 5, with `docs/review-flow.md` as the reference), consequences, alternatives (section 8). It also says why the bump is MINOR: the amendment adds merge requirements. The versioning rule names only added principles or sections, and ADR 0003 called a rule change PATCH, so the reason has to be written down.

## 6. Phases

1. **Phase 1, this plan**, in this order:
   1. `chore/review-flow`: the two commits above, one pull request, squash-merged.
   2. `fix/001`, in parallel with step 1: `scripts/contract-check.mjs` turns off Schemathesis's automatic sign-up (section 9). No behaviour changes, so it is Tier C. It merges before PR #15.
   3. Rebase PR #15 on `main` so that CI runs with the fix. If undocumented 404s follow, choose option A or B (section 9) and apply it; B needs a spec change to 001 first.
   4. Finish PR #15 under the new flow: change T052 to the new order (draft pull request, CI green, staff review, ready, `@coderabbitai review`), answer its 15 CodeRabbit comments, record the risk tier in `spec.md`, settle the Tier A checklist (section 9), and squash-merge it with CI green.
   5. Rebase `feature/002` on `main`, where the docs commit drops out, and start implementation.
2. **Phase 2, needs a spec first**: a repository check in `tests/repo` that reads every `AC-NN.M` in `specs/*/spec.md` and fails unless a test name contains it, with an allow-list for ACs proven by hand in `verification.md` (on 001, AC-01.16). AC-test coverage then becomes a CI gate and replaces the self-review command (4.6). The same check reads `tasks.md`: every AC must appear in a task that names a test file, with the file types of TS-TEST-002 (`*.spec.ts`, `*.int-spec.ts`, `*.e2e.ts`, `*.check.ts`). The tasks half applies from the docs pull request on; the test-name half applies once every task in `tasks.md` is checked off, so a docs pull request does not fail for tests that do not exist yet. Open question: a new feature spec, or an addition to 001's user story 3. The addition is recommended, because user story 3 owns the CI gates and a feature number would otherwise go to tooling.

## 7. Verification

- `pnpm test:repo` passes, which proves the PR template still matches the DoD (AC-01.22).
- `pnpm format:check` and `pnpm lint` pass.
- On the `chore/review-flow` pull request, `@coderabbitai configuration` shows `drafts: false` and ESLint disabled.
- For 002 before implementation: analyze reports no CRITICAL and no HIGH finding, the AC → task command prints nothing (27 of 27 ACs mapped on 2026-12-16), and CI is green on PR #15.
- Measured on the feature `002` pull request, against feature 001:

| Measure                                                            | 001 (baseline)                          | Target on 002                                                              |
| ------------------------------------------------------------------ | --------------------------------------- | -------------------------------------------------------------------------- |
| Staff reviewer runs                                                | 3                                       | 1 (2 only after a Blocker)                                                 |
| Staff reviews of code that CI had not run on                       | 3 of 3                                  | 0: CI is green on the draft first                                          |
| Findings carried forward under a new ID                            | 4 (R012, R013, R016, R017)              | 0                                                                          |
| CodeRabbit comments that repeat a triaged finding with nothing new | None recorded (R015 brought a new fact) | 0; if not, drop the experimental instruction and rely on reply and resolve |
| CodeRabbit reviews before the pull request is marked ready         | — (no draft since the config)           | 0                                                                          |
| Staff reviewer findings on scope creep or contract drift           | 0 (notes only)                          | 0 (owned by converge, CI and CodeRabbit)                                   |

Two measures of the first draft are dropped: CodeRabbit comments that repeat an ESLint error, and CodeRabbit comments on spec form or AC test names. Both were already 0 on PR #14 and PR #15.

## 8. Alternatives considered

- **Drop the staff reviewer.** CodeRabbit sees the diff, not whole files and their callers; for a project whose guarantee is "never sell a seat twice", that context matters. Rejected.
- **Drop CodeRabbit.** It is the only source of secret, SAST and dependency scanning, and the DoD requires it. Rejected.
- **CodeRabbit `chill` profile.** Fewer nitpicks, but the core guarantee warrants assertive. Revisit if the 002 pull request is noisy.
- **`auto_incremental_review: false`.** Fewer comments, but fixes would no longer be verified automatically. Rejected.
- **List the review reports under `knowledge_base.code_guidelines`.** CodeRabbit would apply them as coding standards, not as triage state. Rejected.
- **Keep CodeRabbit's spec-form instruction as a safety net for specs changed after analyze.** Re-running analyze whenever the spec changes (4.3) finds the same problems without PR comments, and on PR #15 the instruction produced none. Rejected. CodeRabbit still reviews the content of specs.
- **Edit the tasks template so that test tasks are required.** PR #11 shows that the template can carry a local edit, but `.claude/skills/speckit-tasks/SKILL.md` (line 147) says the same thing, so the template alone would not change what `/speckit-tasks` writes, and both files are replaced on every Spec Kit upgrade. The AC → test map in `plan.md`, now a CLAUDE.md rule, and the deterministic AC → task check cover the gap. Rejected.
- **Run the staff review before the pull request, with local checks.** CI does not run on a branch push, so the review would start on code that no gate has checked, and running the checks locally is the duplication this plan removes. A draft pull request runs CI at no cost. Rejected.
- **Tiers by branch prefix.** A `fix/NNN` without a behaviour change can still touch a race in seat holds, where whole-file context matters most. Rejected.
- **Keep the whole review flow in CLAUDE.md.** CLAUDE.md is loaded into every session and CodeRabbit reads it as a coding guideline, and a third copy next to the ADR and `docs/review-flow.md` would drift. Rejected.

## 9. Risks and open questions

- The experimental path instruction may not stop repeated findings; the fallback is the documented reply-and-resolve rule.
- Removing the local checks means a failing test is first seen in CI. CI now runs before the staff review, and `/speckit-implement` already runs the tests for each task, so the gap is small.
- The constitution amendment needs the owner's approval in the pull request (Governance).
- **The 002 docs pull request fails two gates (confirmed).** PR #15 is red on `contract` and on `test` (run 49336411361, 2026-12-14). Schemathesis 4.35.3 finds `/auth/register`, `/auth/login` and the bearer scheme and starts its automatic sign-up. The register body is a `$ref`, so building a sign-up body raises `StopIteration` and the run stops with an internal error (exit 2). This happens before any request, so it does not depend on whether the endpoints exist. `test` fails through the AC-01.15 control case (`tests/repo/contract.check.ts`), which runs the same script on the real contract. Checked offline with the pinned image: `[auth] auto-signup = false`, passed with `--config-file`, or an `Authorization` header removes the crash. 002's T049 adds such a header, but only in its last phase and only in the `contract` job.
  - **Fix first, whatever else is chosen:** `scripts/contract-check.mjs` turns off the automatic sign-up, because the project authenticates explicitly (002 research R15). AC-01.15 behaves the same, so this goes on `fix/001` (Tier C) and merges before PR #15.
  - **Then, probably, 404s.** Without the crash, operations that are not built yet will likely answer 404, which the contract does not document. This is not verified yet; the re-run of PR #15 (section 6) shows it. If they do:
    - **A:** the docs pull request keeps the new contract in `specs/NNN/contracts/`, and copying it into `packages/contracts/` becomes the first implementation task. CLAUDE.md's rule that the shared files change when `/speckit-plan` writes contracts, and the Definition of Ready item on contracts, are reworded to match. `pnpm test` stays red locally (the AC-01.15 control case) until the last endpoint is built.
    - **B (recommended):** planned operations carry a marker, and the contract check leaves them out with a Schemathesis filter (`--exclude-tag` or `--exclude-by`; `--exclude-path-regex` was tried and works with the pinned version). The task that builds an operation removes its marker, which is a contract diff that CodeRabbit sees (4.4). Principle II and the Definition of Ready stay as written. B changes what AC-01.15 checks, so it needs a spec change to 001 first.
- **002 has no domain checklist.** 002 is Tier A (authentication, contracts, migrations), but `specs/002-user-auth/checklists/` holds only `requirements.md`, which `/speckit-specify` writes. Either run `/speckit-checklist security` before PR #15 merges, or record in PR #15 that 002 started before the tier rule.
