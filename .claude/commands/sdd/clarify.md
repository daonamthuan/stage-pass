---
description: Resolve ambiguities in a feature spec by asking targeted questions
argument-hint: [feature number, e.g. 007]
---

# /sdd:clarify

Find and resolve ambiguities in a StagePass feature spec before planning.

**Arguments:** $ARGUMENTS

## Find the spec

- If a feature number is given, use `specs/<NNN>-*/spec.md`.
- Otherwise, if the current git branch is `feature/NNN`, use that number.
- Otherwise use the spec with the highest number.
- If no spec is found, tell the user to run `/sdd:specify` first and stop.

## Steps

1. **Read** the spec and the constitution (`specs/mission.md`, `specs/tech-stack.md`, `specs/roadmap.md`).

2. **Scan for ambiguity**, in priority order:
   1. `[NEEDS CLARIFICATION: …]` markers.
   2. ACs that can't be tested as written (no observable outcome, vague words like "fast", "many", "soon", "user-friendly").
   3. Missing cases: error responses, edge cases, limits, permissions per role, and concurrency (two users at once, retries, duplicate requests) for anything touching seats, orders or payments.
   4. Conflicts with the constitution or between sections of the spec.
   5. Terms used inconsistently with the mission (e.g. order state names).

3. **Ask up to 5 questions, one at a time**, using AskUserQuestion:
   - Ask the highest-impact question first.
   - Give 2–4 concrete options and put your recommendation first, marked "(Recommended)", with a one-line reason in its description.
   - Skip questions whose answer would not change the ACs or the design.

4. **After each answer**, update the spec right away:
   - Change the affected sections (stories, ACs, business rules, out of scope). Add new ACs with the next `AC-NN.M` code; never renumber existing ones.
   - Remove the resolved `[NEEDS CLARIFICATION]` marker.
   - Append a row to the Clarifications log: date, question, answer, sections changed.
   - Update `Last updated`.

5. **Finish.**
   - If no markers or open questions remain, set Status to `Clarified` and set Open questions to "None".
   - Report: the questions asked and answers, the ACs added or changed, anything still open, and the next step (`/sdd:plan NNN`, or run `/sdd:clarify NNN` again).

## Rules

- Do not add implementation details to the spec.
- Only edit `spec.md`. Never commit or push.
- If nothing is ambiguous, say so, set Status to `Clarified`, and stop without asking questions.
