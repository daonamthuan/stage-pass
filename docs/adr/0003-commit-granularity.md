# ADR 0003: One commit per part of the work, squash-merged

- **Status**: Accepted, amended by [ADR 0006](0006-one-story-per-feature.md): a feature is one story, so its branch has a spec commit and one code commit. Pull requests are rebase-merged instead of squash-merged. Folding corrections into the commits stays as decided here
- **Date**: 2026-12-10
- **Constitution**: 1.0.0 → 1.0.1 (PATCH), "Commits" rule in Development Workflow and Quality Gates

## Context

The constitution asked for commits that are "small and focused", and CLAUDE.md added "No giant commits". On feature `001` that was read as one or two commits per task. After 25 of 44 tasks the branch already had eight commits, several of them documentation follow-ups to earlier ones, and the owner found the history hard to follow.

Pull requests are already squash-merged (for example #4), so `main` gets one commit per pull request whatever the branch looks like. The branch history matters only while the pull request is open: for review, and for finding where a part of the work changed.

## Decision

- A feature branch reads as a few focused commits, one per part of the work: setup, then one per user story.
- Follow-ups (a fix, a doc correction, the next task of the same story) are amended into their part's commit instead of stacking a new commit.
- Pull requests are squash-merged, so `main` gets one Conventional Commit per feature, referencing AC codes where relevant.

## Consequences

- A branch shows the shape of the feature at a glance, and each commit matches a section of `tasks.md`.
- Amending a pushed commit means a force push. Name the remote commit you last reviewed in the lease, for example `git push --force-with-lease=feature/NNN:<reviewed-sha>`, so the push fails if the remote branch has moved since. A plain `--force-with-lease` only compares against the remote-tracking ref, which a background fetch can advance to a collaborator's commit you have not integrated; the lease would then pass and the push would overwrite it.
- Commits on a branch are larger than before. The commit message lists what the part contains, and the pull request description lists notable decisions.
- release-please reads the squash commit on `main`, so the changelog gets one entry per feature.

## Alternatives considered

- **Keep per-task commits**: easy to make, but the branch history becomes long and full of corrections.
- **One commit per feature branch**: simplest, but a single large diff is hard to review and hides which story a change belongs to.
