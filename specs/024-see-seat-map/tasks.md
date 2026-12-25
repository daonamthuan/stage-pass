# TASK-024: See the seat map of an event

**Input**: Design documents from `/specs/024-see-seat-map/`

**Prerequisites**: spec.md, plan.md, contracts/openapi.yaml, the [design of Phase 1](../../docs/design/phase-1.md) and [ADR 0010](../../docs/adr/0010-standing-and-seated-sections.md). On `main` already: TASK-023

**Tests**: Required. Every AC has at least one test whose name contains its code (constitution, Principle III).

**Gates**: no code before the owner has approved the spec (gate 1). Agents review the code before the owner does (gate 2). This task only reads and does not touch authentication, authorization, seat holds, orders or payments, so it needs no CodeRabbit. After gate 1, commit and push to `feature/024` without asking; never merge unless asked.

**Goal**: Let everyone see what a ticket costs and what is still free, before anyone can hold a seat.

**Done when**: A visitor without an account sees every seat of an event sold by seat, and only the sections of an event sold by section, seated or standing, without learning how many places are left.

**Check it yourself**: set up and start the API as in the [README](../../README.md#get-started). Nobody can add a section yet, so the first line puts two events into the local database, once: a theatre sold by seat with two seats, one of them held, and an open-air concert sold by section with a standing section.

```powershell
"INSERT INTO events (id, organizer_id, name, venue, starts_at, status, selling_mode, max_seats_per_order) VALUES ('00000000-0000-4000-8000-000000000241', gen_random_uuid(), 'Theatre night', 'Opera House', now() + interval '30 days', 'published', 'by_seat', 4), ('00000000-0000-4000-8000-000000000242', gen_random_uuid(), 'Open air', 'Stadium', now() + interval '30 days', 'published', 'by_section', 4); INSERT INTO sections (id, event_id, name, price, seating_type) VALUES ('00000000-0000-4000-9000-000000000241', '00000000-0000-4000-8000-000000000241', 'Stalls', 900000, 'seated'), ('00000000-0000-4000-9000-000000000242', '00000000-0000-4000-8000-000000000242', 'Pit', 1200000, 'standing'); INSERT INTO seats (section_id, row, row_position, number, status) VALUES ('00000000-0000-4000-9000-000000000241', 'A', 1, 1, 'held'), ('00000000-0000-4000-9000-000000000241', 'A', 1, 2, 'available'); INSERT INTO seats (section_id) SELECT '00000000-0000-4000-9000-000000000242' FROM generate_series(1, 3)" | docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

The theatre shows seat A1 as held and A2 as available:

```powershell
curl.exe -i http://localhost:3000/events/00000000-0000-4000-8000-000000000241/seats
```

The concert shows only the section "Pit", standing and available, with no seats and no number:

```powershell
curl.exe -i http://localhost:3000/events/00000000-0000-4000-8000-000000000242/seats
```

- [x] TASK-024 See the seat map of an event, in `apps/api/src/seats/`

  Contract first:
  - [x] `packages/contracts/openapi.yaml`: take over [contracts/openapi.yaml](contracts/openapi.yaml), which adds `GET /events/{eventId}/seats`; then generate and build the types

  Tests:
  - [x] `apps/api/test/support/seats.ts`: put a seated section with its rows, or a standing one with its places, into the database
  - [x] `apps/api/test/seats/seat-map.int-spec.ts`: AC-24.1 to AC-24.6, the edge cases and SC-003, as the plan lists them under "Tests"
  - [x] `apps/api/test/auth/public-operations.int-spec.ts`: add the operation to the approved public ones (FR-001)

  Then build:
  - [x] `apps/api/prisma/schema.prisma` and the migration `seats` that Prisma generates from it (FR-008; plan, "Tables `sections` and `seats`")
  - [x] `apps/api/src/seats/seats.repository.ts`: the sections with all seats, and the sections with whether something is free (FR-002, FR-003, FR-004; plan, "Reading")
  - [x] `apps/api/src/seats/seat-map.ts` and `seats.service.ts`: the answer, the 404 through `events`, and `listSections` for other modules (FR-001, FR-004, FR-005, FR-006, FR-009)
  - [x] `apps/api/src/seats/seats.schemas.ts`, `seats.controller.ts` with `@Public()`, `seats.module.ts`, `apps/api/src/events/events.module.ts` and `apps/api/src/app.module.ts` (FR-001, FR-007, FR-009)

  Finish:
  - [x] Measure SC-001 and SC-002 on the running API (plan, "Tests"); put the result into the pull request
  - [x] `README.md`: the status line says that everyone can see the seat map
  - [x] `docs/tasks.md`: set TASK-024 to `done`
  - [x] Run `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, the unit tests and the integration tests of the changed files, and `pnpm contract:check` against the running API. CI runs the whole suite
  - [x] Do "Check it yourself" by hand
