---
description: 'Task list template for feature implementation'
---

# TASK-NNN: [TITLE]

**Input**: Design documents from `/specs/[###-feature-name]/`

**Prerequisites**: spec.md and plan.md; contracts/ when the API or events change; research.md and data-model.md only if they exist

**Tests**: Required. Every AC has at least one test whose name contains its code (constitution, Principle III).

**Gates**: no code before the owner has approved the spec (gate 1). Agents review the code before the owner does (gate 2). After gate 1, commit and push to `feature/NNN` without asking; never merge unless asked.

<!--
  ============================================================================
  How to fill this in (delete this comment from the generated tasks.md).

  This file is the checklist of one task. The list of all tasks is
  docs/tasks.md (ADR 0006).

  - The story is a result someone can check, not a file to edit. "Done when" is
    plain language: no file, class or library names.
  - No Setup, Foundational or Groundwork section. The work the story needs first
    is the first work item under "Then build".
  - Work items have no ID. They name exact file paths and cite the plan,
    research, contract or data-model.md `Entity.field` instead of repeating it.
    Keep each to one or two sentences: a design decision belongs in plan.md or
    research.md.
  - Once every item is ticked, CI is green without waiting for another story.
    What happens after that (gate 2) is tracked in the pull request, not here.
    Only "Check it yourself", and with it the task itself, can stay open until
    then: the owner's "merge" confirms it, and both are ticked before the merge.
  - If the work items add up to more than about 30 files or 800 added lines
    of code and tests, stop and propose a second task. spec.md keeps one story.
  - Never call anything here a "phase". Phases exist only in specs/roadmap.md.
  ============================================================================
-->

**Goal**: [Why this story exists, in one sentence]

**Done when**: [What someone can now do, or what now holds]

**Check it yourself**: [A command or request the owner can run, and what they should see]

- [ ] TASK-NNN [The result, as an instruction], in `[main folder or file]`

  Contract first (only this story's endpoints and events):
  - [ ] `packages/contracts/[openapi.yaml or asyncapi.yaml]`: [what it adds]

  Tests (writing them first is recommended, above all for concurrency and saga behaviour):
  - [ ] `[path/to/test file]`: AC-NN.1, AC-NN.2 [plus any case the AC text does not spell out]

  Then build:
  - [ ] `[path/to/file]`: [what it does] ([plan, research or data-model.md reference])
  - [ ] `[path/to/file]`: [what it does]

  Finish:
  - [ ] [Checks this story needs beyond its tests: a performance measurement, docs]
  - [ ] Do "Check it yourself" by hand
