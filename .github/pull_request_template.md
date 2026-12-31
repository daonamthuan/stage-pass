## Spec

<!-- Link the feature spec, e.g. specs/007-seat-hold/spec.md, and the issue it closes. -->

- [ ] gate 1: the owner approved the spec, plan and tasks before the code was written <!-- say which commit, where and when: "commit abc1234, in the chat, on YYYY-MM-DD", or link the owner's comment; a task without a spec: tick it and say so -->

- [ ] the Spec Kit commands ran in this order, or the owner agreed to leave one out: `/speckit-specify`, `/speckit-clarify`, `/speckit-plan`, `/speckit-tasks`, `/speckit-analyze`, `/speckit-implement`, `/speckit-converge` <!-- if one was left out, name it, say why, and when the owner agreed; a task without a spec: tick it and say so -->

## Acceptance criteria covered

<!-- List the AC codes this PR implements or tests, e.g. AC-07.1, AC-07.2. -->

## Summary

<!-- What changed and why, in a few lines. Note any decision recorded in an ADR. -->

## Definition of Done

<!-- From .specify/memory/constitution.md. Tick each item; if one doesn't apply, tick it and say why. All of them are ticked before the merge. -->

- [ ] every AC that is not superseded has a passing test
- [ ] CI is green: lint, format check, typecheck, tests and the contract check
- [ ] docs and ADRs are updated
- [ ] the PR has been reviewed by the `staff-reviewer` agent, for a risky task also by CodeRabbit, and then by the owner
- [ ] `CHANGELOG.md` is updated via release-please
