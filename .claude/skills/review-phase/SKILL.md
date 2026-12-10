---
name: review-phase
description: Review one whole phase of the active feature's tasks.md with the Opus reviewer. Use when the user asks to review a phase. Takes the phase number.
---

# Review a phase

Argument: the phase number in the active feature's `tasks.md`. If it is missing, ask which phase.

1. Find the active feature (the branch `feature/NNN` matches `specs/NNN-*`). In `tasks.md`, take the files named by that phase's tasks.
2. Run `pnpm lint`, `pnpm format:check`, `pnpm typecheck` and `pnpm test`. Note failures, and separate the tests that `tasks.md` expects to fail for now. The reviewer should not spend effort on what these already report.
3. Write the phase's changes to `.reviews/phase-<n>.diff`: `git diff origin/main -- <files>` covers committed and uncommitted work. List untracked files of the phase separately. Make sure `.reviews/.gitignore` contains `*`.
4. Start the `commit-reviewer` agent. Give it the feature folder, phase number, diff file path and file list, and say that this is a phase review.
5. Check each finding against the cited lines and drop the wrong ones.
6. Write the result to `.reviews/phase-<n>.md` and show it: failing checks first, then findings by severity, then how many you dropped.
7. Fix nothing until the user says which findings to fix.
