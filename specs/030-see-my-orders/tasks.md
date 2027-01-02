# TASK-030: See my orders

**Input**: Design documents from `/specs/030-see-my-orders/`

**Prerequisites**: spec.md, plan.md, contracts/openapi.yaml, and the [design of Phase 1](../../docs/design/phase-1.md). On `main` already: TASK-026. **Not on `main` yet: TASK-028, which has to be merged before any code of this task**

**Tests**: Required. Every AC has at least one test whose name contains its code (constitution, Principle III).

**Gates**: no code before the owner has approved the spec (gate 1), and none before TASK-028 is on `main` and this branch is rebased, also with the approval (plan, "When the code starts"). Agents review the code before the owner does (gate 2). This task decides who may read an order, so CodeRabbit reviews it too; ask the owner before posting `@coderabbitai review`. After gate 1, commit and push to `feature/030` without asking; never merge unless asked.

**Goal**: Let customers find the seats that they hold, also when they never saw the answer to their request.

**Done when**: Someone who is logged in can go through all orders that they made and open one of them, and nobody can find an order of someone else.

**Check it yourself**: set up and start the API as in the [README](../../README.md#get-started). There is no new migration. If no section can be added through the API yet, the first line puts an event with the free seats A1 to A3 into the local database, once.

```powershell
"INSERT INTO events (id, organizer_id, name, venue, starts_at, status, selling_mode, max_seats_per_order, created_by, updated_by) VALUES ('00000000-0000-4000-8000-000000000301', gen_random_uuid(), 'Jazz night', 'Opera House', now() + interval '30 days', 'published', 'by_seat', 3, gen_random_uuid(), gen_random_uuid()); INSERT INTO sections (id, event_id, name, price, seating_type, created_by, updated_by) VALUES ('00000000-0000-4000-9000-000000000301', '00000000-0000-4000-8000-000000000301', 'Stalls', 900000, 'seated', gen_random_uuid(), gen_random_uuid()); INSERT INTO seats (id, section_id, row, row_position, number, created_by, updated_by) SELECT ('00000000-0000-4000-a000-00000000030' || n)::uuid, '00000000-0000-4000-9000-000000000301', 'A', 1, n, gen_random_uuid(), gen_random_uuid() FROM generate_series(1, 3) n" | docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

Chi and Dan register and log in:

```powershell
'chi30', 'dan30' | ForEach-Object { Invoke-RestMethod -Method Post -Uri http://localhost:3000/auth/register -ContentType application/json -Body "{`"email`":`"$_@example.com`",`"password`":`"correct-horse-1`"}" }
```

```powershell
$chi, $dan = 'chi30', 'dan30' | ForEach-Object { @{ Authorization = 'Bearer ' + (Invoke-RestMethod -Method Post -Uri http://localhost:3000/auth/login -ContentType application/json -Body "{`"email`":`"$_@example.com`",`"password`":`"correct-horse-1`"}").accessToken } }
```

Chi holds A1, and then A2 and A3:

```powershell
'["00000000-0000-4000-a000-000000000301"]', '["00000000-0000-4000-a000-000000000302","00000000-0000-4000-a000-000000000303"]' | ForEach-Object { Invoke-RestMethod -Method Post -Uri http://localhost:3000/orders -Headers $chi -ContentType application/json -Body "{`"eventId`":`"00000000-0000-4000-8000-000000000301`",`"seatIds`":$_}" }
```

Her list, one order per page: first the order with A2 and A3, and a `nextCursor`. The second line shows the order with A1, and `nextCursor` is `null`.

```powershell
$page = Invoke-RestMethod -Uri 'http://localhost:3000/orders?limit=1' -Headers $chi; $page | ConvertTo-Json -Depth 6
```

```powershell
Invoke-RestMethod -Uri "http://localhost:3000/orders?limit=1&cursor=$($page.nextCursor)" -Headers $chi | ConvertTo-Json -Depth 6
```

Chi can open her order, and Dan gets a 404 for it:

```powershell
curl.exe -i -H "Authorization: $($chi.Authorization)" "http://localhost:3000/orders/$($page.items[0].id)"
```

```powershell
curl.exe -i -H "Authorization: $($dan.Authorization)" "http://localhost:3000/orders/$($page.items[0].id)"
```

- [ ] TASK-030 See my orders, in `apps/api/src/booking/`

  Before anything else:
  - [x] TASK-028 is on `main`, this branch is rebased onto it, and the comparison in the plan ("When the code starts") changes nothing in the spec, or the owner has approved the change

  Contract first:
  - [x] `packages/contracts/openapi.yaml`: take over what [contracts/openapi.yaml](contracts/openapi.yaml) adds, `GET /orders`, `GET /orders/{orderId}`, `OrderPage` and the sentence in `CustomerOrder.seats`; then generate and build the types

  Tests:
  - [x] `apps/api/test/support/booking.ts`: put an order with a chosen customer, time, status and price into the database
  - [x] `apps/api/test/booking/see-orders.int-spec.ts`: AC-30.1 to AC-30.5, SC-001 and SC-002, as the plan lists them under "Tests"
  - [x] `apps/api/src/common/paging/page-query.spec.ts` and `page-cursor.spec.ts`: AC-30.2 and AC-30.3, next to the cases of AC-23.3 and AC-23.4 that move here from `apps/api/src/events/`

  Then build:
  - [x] `apps/api/src/common/paging/`: `page-cursor.ts`, `page-query.ts` and `page.ts`, moved out of `apps/api/src/events/`, which uses them from there (FR-007, FR-008; plan, "Pages")
  - [x] `apps/api/src/seats/seats.repository.ts` and `seats.service.ts`: `findLocations`, sorted and without a price (FR-003, FR-004; plan, "Where the seats are")
  - [x] `apps/api/src/booking/orders.repository.ts`: the orders of a customer after a cursor, and one of them, both with the customer in the query (FR-002, FR-005, FR-006)
  - [x] `apps/api/src/booking/orders.service.ts` and `customer-order.ts`: the page, the seats of each order with the price that the order keeps, and the 404 (FR-001, FR-003, FR-004, FR-007)
  - [x] `apps/api/src/booking/orders.schemas.ts` and `orders.controller.ts`: both operations, for every role; a cursor with the year 0 is refused (FR-001, FR-002, FR-008)

  Finish:
  - [x] Measure SC-003 on the running API, and put the result into the pull request
  - [x] `README.md`: the status line says that customers can see their orders
  - [x] `docs/tasks.md`: set TASK-030 to `done`
  - [x] Run the new, moved and changed test files, `browse-events.int-spec.ts`, `pnpm lint`, `pnpm format:check` and `pnpm typecheck` here, and leave the whole suite and the contract check to CI
  - [ ] Do "Check it yourself" by hand
