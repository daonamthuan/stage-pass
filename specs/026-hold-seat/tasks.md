# TASK-026: Hold a seat

**Input**: Design documents from `/specs/026-hold-seat/`

**Prerequisites**: spec.md, plan.md, contracts/openapi.yaml, and the [design of Phase 1](../../docs/design/phase-1.md). On `main` already: TASK-010, TASK-021, TASK-024, TASK-036 and TASK-042

**Tests**: Required. Every AC has at least one test whose name contains its code (constitution, Principle III).

**Gates**: no code before the owner has approved the spec (gate 1). Agents review the code before the owner does (gate 2). This task holds seats and creates orders, so CodeRabbit reviews it too; ask the owner before posting `@coderabbitai review`. After gate 1, commit and push to `feature/026` without asking; never merge unless asked.

**Goal**: Let a customer take a seat in such a way that nobody else can, however many try at the same moment.

**Done when**: Of 100 customers who ask for the same seat at once, exactly one has an order with it, and the other 99 are told that it is taken.

**Check it yourself**: set up and start the API as in the [README](../../README.md#get-started), with the new migration. If the local database has rows from before TASK-042, empty it first, as the README says. Nobody can add seats through the API yet, so the first line puts an event with the free seats A1 and A2 into the local database, once.

```powershell
"INSERT INTO events (id, organizer_id, name, venue, starts_at, status, selling_mode, max_seats_per_order, created_by, updated_by) VALUES ('00000000-0000-4000-8000-000000000261', gen_random_uuid(), 'Theatre night', 'Opera House', now() + interval '30 days', 'published', 'by_seat', 4, gen_random_uuid(), gen_random_uuid()); INSERT INTO sections (id, event_id, name, price, seating_type, created_by, updated_by) VALUES ('00000000-0000-4000-9000-000000000261', '00000000-0000-4000-8000-000000000261', 'Stalls', 900000, 'seated', gen_random_uuid(), gen_random_uuid()); INSERT INTO seats (id, section_id, row, row_position, number, created_by, updated_by) VALUES ('00000000-0000-4000-a000-000000000261', '00000000-0000-4000-9000-000000000261', 'A', 1, 1, gen_random_uuid(), gen_random_uuid()), ('00000000-0000-4000-a000-000000000262', '00000000-0000-4000-9000-000000000261', 'A', 1, 2, gen_random_uuid(), gen_random_uuid())" | docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

Ana registers and logs in:

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:3000/auth/register -ContentType application/json -Body '{"email":"ana26@example.com","password":"correct-horse-1"}'
```

```powershell
$login = Invoke-RestMethod -Method Post -Uri http://localhost:3000/auth/login -ContentType application/json -Body '{"email":"ana26@example.com","password":"correct-horse-1"}'
```

She holds seat A1. The first time, the answer is 201 with an order for row A, number 1, at 900,000 VND. Run the line again: 409 with `"code":"SEAT_UNAVAILABLE"`.

```powershell
'{"eventId":"00000000-0000-4000-8000-000000000261","seatIds":["00000000-0000-4000-a000-000000000261"]}' | curl.exe -i -H "Content-Type: application/json" -H "Authorization: Bearer $($login.accessToken)" --data "@-" http://localhost:3000/orders
```

Now 100 requests want seat A2 at the same moment. The line prints `1 x 201, 99 x 409`:

```powershell
node -e "Promise.all(Array.from({length:100},()=>fetch('http://localhost:3000/orders',{method:'POST',headers:{authorization:'Bearer '+process.argv[1],'content-type':'application/json'},body:JSON.stringify({eventId:process.argv[2],seatIds:[process.argv[3]]})}).then(r=>r.status))).then(s=>console.log(s.filter(x=>x===201).length+' x 201, '+s.filter(x=>x===409).length+' x 409'))" $login.accessToken 00000000-0000-4000-8000-000000000261 00000000-0000-4000-a000-000000000262
```

The seat map shows both seats as held:

```powershell
curl.exe -i http://localhost:3000/events/00000000-0000-4000-8000-000000000261/seats
```

The database shows who did it. In both rows, all four columns have the ID of Ana:

```powershell
"select orders.customer_id, orders.created_by, order_seats.created_by, seats.updated_by from orders join order_seats on order_id = orders.id join seats on seats.id = seat_id" | docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

- [x] TASK-026 Hold a seat, in `apps/api/src/booking/` and `apps/api/src/seats/`

  Contract first:
  - [x] `packages/contracts/openapi.yaml`: take over what [contracts/openapi.yaml](contracts/openapi.yaml) adds, `POST /orders`, the tag `orders` and the four schemas; then generate and build the types

  Tests, the one with 100 requests first. It has to fail while the lock is missing:
  - [x] `apps/api/test/support/booking.ts`: put customers into the database, as the test user, and sign a token for each (plan, "Tests")
  - [x] `apps/api/test/booking/hold-seat.int-spec.ts`: AC-26.1 to AC-26.6, SC-001 and SC-003, as the plan lists them under "Tests", also who is named in each row and the whole milliseconds
  - [x] `apps/api/src/seats/seat-status.spec.ts`: AC-26.3, every pair of states
  - [x] `apps/api/src/booking/customer-order.spec.ts`: AC-26.1, a seat without a row and a number (FR-010)
  - [x] `apps/api/src/common/validation/validation-messages.spec.ts`: AC-26.6, a row for the text of a list

  Then build:
  - [x] `apps/api/prisma/schema/`: `order.prisma` and `order-seat.prisma` with the audit columns, the relation in `seat.prisma` and `partialIndexes` in `schema.prisma`; then the migration `orders` that Prisma generates, with a timestamp newer than every migration on `main` (FR-002, FR-003, FR-006; plan, "Tables `orders` and `order_seats`")
  - [x] `apps/api/src/seats/seat-status.ts`, `seats.repository.ts` and `seats.service.ts`: the allowed change, the lock, and `hold` with its 404 and 409, which names the customer in the seat (FR-002, FR-005, FR-008, FR-011; plan, "The lock"); the text of the 409 in `apps/api/src/common/errors/error-messages.ts`
  - [x] `apps/api/src/common/validation/validation-messages.ts`: the three new texts (FR-009)
  - [x] `apps/api/src/booking/orders.schemas.ts` and `customer-order.ts`: the request, strict and tied to the contract, and the answer, with the amount in VND that moves from `seats/seat-map.ts` to `common/money.ts` (FR-001, FR-005, FR-009, FR-010)
  - [x] `apps/api/src/booking/orders.repository.ts` and `orders.service.ts`: the checks of the event, the transaction and the insert, which names the customer in both rows (FR-001, FR-004, FR-005, FR-006, FR-008, FR-009)
  - [x] `apps/api/src/booking/orders.controller.ts` with `@Roles('customer')` and the ID from `@CurrentUser()`, `booking.module.ts` and `apps/api/src/app.module.ts` (FR-005, FR-007)

  Finish:
  - [x] Measure SC-002 on the running API, and put the result into the pull request
  - [x] `README.md`: the status line says that customers can hold a seat
  - [x] `docs/tasks.md`: set TASK-026 to `done`
  - [x] Run the new and changed test files, `pnpm lint`, `pnpm format:check` and `pnpm typecheck` here, and leave the whole suite and the contract check to CI
  - [x] Do "Check it yourself" by hand
