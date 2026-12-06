---
description: Create a new feature spec (specs/NNN-slug/spec.md) from a feature description
argument-hint: <feature description>
---

# /sdd:specify

Create a new feature specification for StagePass following Spec-Driven Development.

**Feature description:** $ARGUMENTS

If the description is empty, ask the user what feature they want to specify and stop.

## Steps

1. **Read the constitution.** Read `specs/mission.md`, `specs/tech-stack.md` and `specs/roadmap.md`. They override everything else.
   - If the feature conflicts with the constitution (e.g. it adds a technology that isn't in the tech stack, or contradicts a principle), **stop**. Name the conflict and suggest amending the constitution through a PR + ADR. Do not continue.

2. **Pick the feature number and slug.**
   - List the folders matching `specs/[0-9][0-9][0-9]-*`. NNN = highest number + 1, zero-padded to 3 digits (first feature = `001`).
   - Slug = 2–4 lowercase kebab-case words from the description (e.g. `seat-hold`).
   - Folder = `specs/NNN-slug/`. If it already exists, stop and tell the user.

3. **Check the roadmap phase.** Decide which phase in `specs/roadmap.md` the feature belongs to. If that phase comes after the current one (the earliest phase whose features aren't all `Done`), warn the user and ask whether to continue.

4. **Ask about the branch.** Run `git rev-parse --is-inside-work-tree`.
   - In a git repo: use AskUserQuestion to ask "Create and switch to branch `feature/NNN`?" with options Yes / No. On Yes, run `git switch -c feature/NNN` (or `git switch feature/NNN` if it already exists). Never commit.
   - Not a git repo: tell the user the branch was skipped because this isn't a git repo.

5. **Write the spec.** Copy `.claude/templates/spec-template.md` to `specs/NNN-slug/spec.md` and fill it in:
   - Status `Draft`, feature `NNN-slug`, branch `feature/NNN`, phase, today's date.
   - Describe **what** and **why** only. No frameworks, tables or endpoints.
   - Stories are `US-NN`, where NN is the feature number without leading zeros, padded to 2 digits (`007` → `US-07`; `112` → `US-112`).
   - Acceptance criteria are `AC-NN.M`, in Given/When/Then form, one behaviour each, observable and testable. Cover the happy path, error cases, edge cases and — where seats, orders or payments are involved — concurrency.
   - Reference the NFRs from `specs/mission.md` that apply.
   - Fill in out-of-scope items.
   - **Never guess.** Where an important decision is missing, write `[NEEDS CLARIFICATION: <question>]` inline and list it under Open questions. Use **at most 3** markers; use sensible defaults for minor details and state them as business rules.
   - Remove template comments that were filled in.

6. **Report** to the user:
   - the path of the spec and the branch (or why it was skipped)
   - the list of AC codes with one-line titles
   - the open questions
   - the next step: `/sdd:clarify NNN` if there are open questions, otherwise `/sdd:plan NNN`

## Rules

- Write in English.
- Only create or edit files under `specs/NNN-slug/`. Do not write code, contracts or ADRs.
- Never commit or push.
