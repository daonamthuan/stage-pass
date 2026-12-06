---
description: Produce the technical plan for a clarified spec, update contracts and record ADRs
argument-hint: <feature number> [technical notes]
---

# /sdd:plan

Create the technical design for a StagePass feature.

**Arguments:** $ARGUMENTS
The first argument is the feature number (e.g. `007`). Anything after it is technical guidance from the user (preferred approach, constraints) and must be respected unless it conflicts with the constitution.

If no feature number is given, use the current `feature/NNN` branch; otherwise ask the user.

## Gate

1. Read `specs/<NNN>-*/spec.md`. If it is missing, tell the user to run `/sdd:specify` and stop.
2. If the spec still has `[NEEDS CLARIFICATION` markers or open questions, **stop** and tell the user to run `/sdd:clarify NNN`.
3. Read the constitution: `specs/mission.md`, `specs/tech-stack.md`, `specs/roadmap.md`.
4. Read existing context so the design is consistent:
   - `packages/contracts/openapi.yaml` and `packages/contracts/asyncapi.yaml`, if they exist
   - `docs/adr/` (existing decisions)
   - other `specs/*/plan.md` files the feature depends on
   - existing code in `apps/` and `packages/`, if any

## Steps

1. **Write `plan.md`.** Copy `.claude/templates/plan-template.md` to `specs/NNN-slug/plan.md` and fill in every section:
   - **Constitution check:** tick each box honestly. A box that can't be ticked needs a justification and an ADR; if the deviation is not acceptable, stop and report it instead of planning around it.
   - **Design:** stay within the current roadmap phase and architecture stage (e.g. no separate services before Phase 3).
   - **Data model delta:** Prisma models, fields, indexes and constraints that enforce the business rules (e.g. unique constraints against double selling).
   - **Contract delta:** every endpoint and event, each linked to the ACs it serves. Use error codes from the spec (e.g. `409 SEAT_UNAVAILABLE`), and the `Idempotency-Key` / `X-Correlation-Id` headers where relevant.
   - **State machine:** only transitions allowed by `specs/mission.md#order-lifecycle`.
   - **Concurrency and consistency:** say how races are prevented, and what happens on retries and failures.
   - **Test strategy:** one row per AC with the test level and planned test file. Concurrency ACs use integration tests against real Postgres/Redis (Testcontainers), never mocks.

2. **Update the contracts (contract-first).**
   - Create `packages/contracts/openapi.yaml` (OpenAPI 3.1) and/or `packages/contracts/asyncapi.yaml` (AsyncAPI 3.0) as minimal valid skeletons if they don't exist. Use `info.title: StagePass API` / `StagePass Events`.
   - Add or change every path, schema, error response and event listed in the plan. Reuse existing schemas; define a shared `Error` schema with `code` and `message` if there is none.
   - Don't remove or break existing operations unless the spec says so.

3. **Record decisions as ADRs.** For each architectural decision (new pattern, technology use, locking strategy, deviation from the constitution), create `docs/adr/NNNN-kebab-title.md`, where NNNN is the next 4-digit number in `docs/adr/` (first = `0001`). Use this format:

   ```markdown
   # NNNN. <Title>
   - Status: Accepted | Proposed
   - Date: YYYY-MM-DD
   - Related: specs/NNN-slug

   ## Context
   ## Options considered
   ## Decision
   ## Consequences
   ```

   Link each ADR in the plan's ADR section. Don't create ADRs for routine choices.

4. **Update the spec status** to `Planned` and its `Last updated` date.

5. **Report:**
   - a summary of the design
   - the contract changes
   - the ADRs created
   - any risks
   - the next step: `/sdd:tasks NNN`

## Rules

- Do not change the spec's behaviour. If planning reveals a gap in the spec, stop and suggest `/sdd:clarify NNN`.
- Do not write application code.
- Never commit or push.
