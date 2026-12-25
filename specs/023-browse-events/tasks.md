# TASK-023: Browse upcoming events

**Input**: Design documents from `/specs/023-browse-events/`

**Prerequisites**: spec.md, plan.md, contracts/openapi.yaml, and the [design of Phase 1](../../docs/design/phase-1.md). On `main` already: TASK-007 and TASK-014

**Tests**: Required. Every AC has at least one test whose name contains its code (constitution, Principle III).

**Gates**: no code before the owner has approved the spec (gate 1). Agents review the code before the owner does (gate 2). This task does not touch authentication, authorization, seat holds, orders or payments, so it needs no CodeRabbit. After gate 1, commit and push to `feature/023` without asking; never merge unless asked.

**Goal**: Let everyone find an event, before anyone can hold a seat in it.

**Done when**: A visitor without an account can go through all upcoming events and open one of them, and nobody can find a draft.

**Check it yourself**: set up and start the API as in the [README](../../README.md#get-started). Nobody can create an event yet, so the first line puts a published event and a draft into the local database. The second answers 200 with the published one only.

```powershell
"INSERT INTO events (organizer_id, name, venue, starts_at, status, selling_mode, max_seats_per_order) VALUES (gen_random_uuid(), 'Spring concert', 'Opera House', now() + interval '30 days', 'published', 'by_seat', 4), (gen_random_uuid(), 'Secret draft', 'Opera House', now() + interval '30 days', 'draft', 'by_seat', 4)" | docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

```powershell
curl.exe -i http://localhost:3000/events
```

- [x] TASK-023 Browse upcoming events, in `apps/api/src/events/`

  Contract first:
  - [x] `packages/contracts/openapi.yaml`: take over [contracts/openapi.yaml](contracts/openapi.yaml), which adds `GET /events` and `GET /events/{eventId}`; then generate and build the types

  Tests:
  - [x] `apps/api/test/support/events.ts`: put events into the database
  - [x] `apps/api/test/events/browse-events.int-spec.ts`: AC-23.1 to AC-23.6, as the plan lists them under "Tests"
  - [x] `apps/api/src/events/events.schemas.spec.ts`: AC-23.3 for the default and the limits of a page
  - [x] `apps/api/src/events/event-cursor.spec.ts`: AC-23.4 for texts that are no cursor

  Then build:
  - [x] `apps/api/prisma/schema.prisma` and the migration `events` (plan, "Table `events`")
  - [x] `apps/api/src/events/event-cursor.ts` and `events.schemas.ts` (FR-005, FR-006; plan, "Pages")
  - [x] `apps/api/src/events/events.repository.ts`: the upcoming events after a cursor, and one published event (FR-002, FR-003, FR-004)
  - [x] `apps/api/src/events/events.service.ts` and `published-event.ts`: the page with its next cursor, the 404, and the six fields (FR-001, FR-005, FR-007)
  - [x] `apps/api/src/events/events.controller.ts`, `events.module.ts` and `apps/api/src/app.module.ts` (FR-001, FR-008). If TASK-009 is on `main` by then: `@Public()` on both operations, and both in its list of approved public operations

  Finish:
  - [x] Measure the rows that the first and the last page of 10,000 events read (SC-003; plan, "Tests"); put the result into the pull request
  - [x] `docs/tasks.md`: set TASK-023 to `done`
  - [x] Run `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, and `pnpm contract:check` against the running API
  - [x] Do "Check it yourself" by hand
