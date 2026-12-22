---
description: 'Task list template for feature implementation'
---

# Tasks: [FEATURE NAME]

**Input**: Design documents from `/specs/[###-feature-name]/`

**Prerequisites**: plan.md (required), spec.md (required for user stories), research.md, data-model.md, contracts/

**Tests**: Required. Every AC has at least one test whose name contains its code (constitution, Principle III).

**Pace**: one story at a time, then stop for review. Never commit or push unless asked.

<!--
  ============================================================================
  How to fill this in (delete this comment from the generated tasks.md).

  A story is a result, not a file. The owner reads only "Stories at a glance",
  so that table alone must show what the feature gains and how far it is.

  - One story here = one user story in spec.md, with the same number.
  - One story = one task ID (T001, T002, ...) = one review = one result someone
    can check. If a story is too large to review in one sitting, or makes no
    sense on its own, split or merge it in spec.md first.
  - No separate Setup or Foundational section. Put shared work in the first
    story that needs it. Only when that would make the story too large to
    review, add an unnumbered "Groundwork" section before Story 1, and say what
    can be checked once it is done.
  - The unnumbered "Final checks" section holds the cross-cutting checks
    (performance, docs, all gates).
  - "When it is done" is plain language: no file, class or library names.
  - Work items under a task have no ID. They name exact file paths and cite the
    plan, research, contract or data-model.md `Entity.field` instead of
    repeating it. Keep each to one or two sentences: a design decision belongs
    in plan.md or research.md.
  - Never call a story a "phase". Phases exist only in specs/roadmap.md.
  ============================================================================
-->

## Stories at a glance

| Story        | When it is done                              | ACs               | Status |
| ------------ | -------------------------------------------- | ----------------- | ------ |
| 1. [Name]    | [What someone can now do, or what now holds] | AC-NN.1 – AC-NN.4 | To do  |
| 2. [Name]    | [What someone can now do, or what now holds] | AC-NN.5 – AC-NN.7 | To do  |
| Final checks | [What is now proven about the whole feature] | [remaining ACs]   | To do  |

Status is `To do`, `In progress` or `Done`.

---

## Story 1: [Name] (P1) 🎯 MVP

**Goal**: [Why this story exists, in one sentence]

**Check it yourself**: [A command or request the owner can run, and what they should see]

- [ ] T001 [US1] [The result, as an instruction], in `[main folder or file]`

  Tests first (they must fail before the code exists):
  - [ ] `[path/to/test file]`: AC-NN.1, AC-NN.2 [plus any case the AC text does not spell out]

  Then build:
  - [ ] `[path/to/file]`: [what it does] ([plan, research or data-model.md reference])
  - [ ] `[path/to/file]`: [what it does]

---

## Story 2: [Name] (P2)

**Goal**: [Why this story exists, in one sentence]

**Check it yourself**: [A command or request the owner can run, and what they should see]

- [ ] T002 [US2] [The result, as an instruction], in `[main folder or file]`

  Tests first (they must fail before the code exists):
  - [ ] `[path/to/test file]`: AC-NN.5

  Then build:
  - [ ] `[path/to/file]`: [what it does]

---

## Final checks

**Goal**: The whole feature meets the Definition of Done.

- [ ] T00N Prove the cross-cutting requirements and prepare the PR, in `specs/[###-feature-name]/`
  - [ ] [Cross-story tests, performance measurement, docs]
  - [ ] Walk through `quickstart.md` by hand
  - [ ] Run every gate, then the `staff-reviewer` agent, and resolve its findings

---

## Order

[Only what the story numbers don't already say: which stories can swap or run in parallel, and why.]
