# TASK-028: Hold several seats at once, or none

**Input**: Design documents from `/specs/028-hold-several-seats/`

**Prerequisites**: spec.md, plan.md, contracts/openapi.yaml, and the [design of Phase 1](../../docs/design/phase-1.md). On `main` already: TASK-026

**Tests**: Required. Every AC has at least one test whose name contains its code (constitution, Principle III).

**Gates**: no code before the owner has approved the spec (gate 1). Agents review the code before the owner does (gate 2). This task holds seats and creates orders, so CodeRabbit reviews it too; ask the owner before posting `@coderabbitai review`. After gate 1, commit and push to `feature/028` without asking; never merge unless asked.

**Goal**: Let a group sit where it chose, without ever leaving it with only some of its seats.

**Done when**: A customer holds up to as many seats as the event allows in one order, and whoever asks for a seat that is taken gets none of the others either.

**Check it yourself**: set up and start the API as in the [README](../../README.md#get-started). There is no new migration. Nobody can add seats through the API yet, so the first line puts an event with the free seats A1 to A4 into the local database, once. It allows 3 seats per order.

```powershell
"INSERT INTO events (id, organizer_id, name, venue, starts_at, status, selling_mode, max_seats_per_order, created_by, updated_by) VALUES ('00000000-0000-4000-8000-000000000281', gen_random_uuid(), 'Family night', 'Opera House', now() + interval '30 days', 'published', 'by_seat', 3, gen_random_uuid(), gen_random_uuid()); INSERT INTO sections (id, event_id, name, price, seating_type, created_by, updated_by) VALUES ('00000000-0000-4000-9000-000000000281', '00000000-0000-4000-8000-000000000281', 'Stalls', 900000, 'seated', gen_random_uuid(), gen_random_uuid()); INSERT INTO seats (id, section_id, row, row_position, number, created_by, updated_by) SELECT ('00000000-0000-4000-a000-00000000028' || n)::uuid, '00000000-0000-4000-9000-000000000281', 'A', 1, n, gen_random_uuid(), gen_random_uuid() FROM generate_series(1, 4) n" | docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

Ben registers and logs in:

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:3000/auth/register -ContentType application/json -Body '{"email":"ben28@example.com","password":"correct-horse-1"}'
```

```powershell
$login = Invoke-RestMethod -Method Post -Uri http://localhost:3000/auth/login -ContentType application/json -Body '{"email":"ben28@example.com","password":"correct-horse-1"}'
```

He holds A2 and A1: 201 with one order that lists A1 and then A2. The terminal of the API shows `Order changed` with the ID of the order.

```powershell
'{"eventId":"00000000-0000-4000-8000-000000000281","seatIds":["00000000-0000-4000-a000-000000000282","00000000-0000-4000-a000-000000000281"]}' | curl.exe -i -H "Content-Type: application/json" -H "Authorization: Bearer $($login.accessToken)" --data "@-" http://localhost:3000/orders
```

He asks for A2 and A3: 409 with `"code":"SEAT_UNAVAILABLE"`.

```powershell
'{"eventId":"00000000-0000-4000-8000-000000000281","seatIds":["00000000-0000-4000-a000-000000000282","00000000-0000-4000-a000-000000000283"]}' | curl.exe -i -H "Content-Type: application/json" -H "Authorization: Bearer $($login.accessToken)" --data "@-" http://localhost:3000/orders
```

The seat map shows A1 and A2 as held, and A3 and A4 as available:

```powershell
curl.exe -i http://localhost:3000/events/00000000-0000-4000-8000-000000000281/seats
```

Now the event starts:

```powershell
"UPDATE events SET starts_at = now() WHERE id = '00000000-0000-4000-8000-000000000281'" | docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

A3 is free, but nobody can hold it any more: 409 with `"code":"EVENT_ALREADY_STARTED"`.

```powershell
'{"eventId":"00000000-0000-4000-8000-000000000281","seatIds":["00000000-0000-4000-a000-000000000283"]}' | curl.exe -i -H "Content-Type: application/json" -H "Authorization: Bearer $($login.accessToken)" --data "@-" http://localhost:3000/orders
```

- [ ] TASK-028 Hold several seats at once, or none, in `apps/api/src/booking/` and `apps/api/src/seats/`

  Contract first:
  - [ ] `packages/contracts/openapi.yaml`: take over what [contracts/openapi.yaml](contracts/openapi.yaml) changes in `POST /orders`, `CreateOrderRequest` and `CustomerOrder`; then generate and build the types

  Tests, the one for the lock order first. It has to fail while `ORDER BY seats.id` is missing (plan, "Tests"):
  - [ ] `apps/api/test/support/booking.ts`: the helpers that both files need, taken out of `hold-seat.int-spec.ts`
  - [ ] `apps/api/test/booking/hold-several-seats.int-spec.ts`: AC-28.1 to AC-28.6, SC-001 and SC-003, as the plan lists them
  - [ ] `apps/api/test/booking/hold-seat.int-spec.ts`: remove the row of AC-26.6 that refuses two seats, and use the new text for an empty list (spec, "What this replaces")

  Then build:
  - [ ] `apps/api/src/common/validation/validation-messages.ts` and `apps/api/src/common/errors/error-messages.ts`: the texts for no seat, too many, one twice and an event that has started (FR-005, FR-009)
  - [ ] `apps/api/src/booking/orders.schemas.ts`: 1 to 10 seats, none twice, whatever the case of the ID (FR-001, FR-005)
  - [ ] `apps/api/src/seats/seats.repository.ts`: the locking query inside a `WITH`, with the order of the seat map around it (FR-003, FR-004, FR-007; plan, "The lock")
  - [ ] `apps/api/src/booking/orders.repository.ts`: `hasPassed`, on the clock of the database (FR-006; plan, "The start of the event")
  - [ ] `apps/api/src/booking/orders.service.ts`: the limit of the event, both checks of the start, and the log line after the commit (FR-001, FR-002, FR-006, FR-008)

  Finish:
  - [ ] Measure SC-002 on the running API, also for 100 requests for one seat, and put the results into the pull request
  - [ ] `README.md`: the status line says that customers can hold several seats at once
  - [ ] `docs/tasks.md`: set TASK-028 to `done`
  - [ ] Run the new and changed test files, `pnpm lint`, `pnpm format:check` and `pnpm typecheck` here, and leave the whole suite and the contract check to CI
  - [ ] Do "Check it yourself" by hand
