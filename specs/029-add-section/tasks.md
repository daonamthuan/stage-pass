# TASK-029: Add a section of seats with a price

**Input**: Design documents from `/specs/029-add-section/`

**Prerequisites**: spec.md, plan.md, contracts/openapi.yaml, and the [design of Phase 1](../../docs/design/phase-1.md). On `main` already: TASK-024, TASK-027 and TASK-042. **Not on `main` yet: TASK-028.** No code before it is merged and this branch is rebased onto it (plan, "Open at the same time")

**Tests**: Required. Every AC has at least one test whose name contains its code (constitution, Principle III).

**Gates**: no code before the owner has approved the spec (gate 1) and TASK-028 is on `main`. Agents review the code before the owner does (gate 2). This task lets a caller change an event that must be their own, which is authorization, so CodeRabbit reviews it too; ask the owner before posting `@coderabbitai review`. After gate 1, commit and push to `feature/029` without asking; never merge unless asked.

**Goal**: Give an event something to sell, without anyone touching the database.

**Done when**: An organizer adds a section with one request and gets exactly the seats they asked for, or none, and nobody else can add one to their event.

**Check it yourself**: set up and start the API as in the [README](../../README.md#get-started). There is no new migration. The first line registers Ana. The second makes her an organizer in the local database, which is quicker here than creating an admin first. The third logs her in.

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:3000/auth/register -ContentType application/json -Body '{"email":"ana29@example.com","password":"correct-horse-1"}'
```

```powershell
docker compose exec postgres psql -U stagepass -d stagepass -c "UPDATE users SET role = 'organizer', updated_by = id, updated_at = now() WHERE email = 'ana29@example.com'"
```

```powershell
$login = Invoke-RestMethod -Method Post -Uri http://localhost:3000/auth/login -ContentType application/json -Body '{"email":"ana29@example.com","password":"correct-horse-1"}'
```

Ana creates an event sold by seat.

```powershell
$event29 = Invoke-RestMethod -Method Post -Uri http://localhost:3000/events -Headers @{ Authorization = "Bearer $($login.accessToken)" } -ContentType application/json -Body '{"name":"Spring concert","venue":"Opera House","startsAt":"2099-05-01T19:30:00+07:00","sellingMode":"by_seat","maxSeatsPerOrder":4}'; $event29
```

She adds a section with rows of 3 and 2 seats. The answer says `seatCount` 5. Run the line again: 409, because the name is taken.

```powershell
Invoke-RestMethod -Method Post -Uri "http://localhost:3000/events/$($event29.id)/sections" -Headers @{ Authorization = "Bearer $($login.accessToken)" } -ContentType application/json -Body '{"name":"Stalls","price":900000,"seatingType":"seated","rows":[3,2]}'
```

She publishes the event.

```powershell
Invoke-RestMethod -Method Post -Uri "http://localhost:3000/events/$($event29.id)/publish" -Headers @{ Authorization = "Bearer $($login.accessToken)" }
```

Everyone sees the seats A1, A2, A3, B1 and B2, all `available`.

```powershell
(Invoke-RestMethod -Uri "http://localhost:3000/events/$($event29.id)/seats").sections.seats
```

- [ ] TASK-029 Add a section of seats with a price, in `apps/api/src/seats/`

  Contract first:
  - [ ] `packages/contracts/openapi.yaml`: take over what [contracts/openapi.yaml](contracts/openapi.yaml) changes (plan, "Contract"), not the whole copy; then generate and build the types

  Tests, the ones for requests at the same moment first:
  - [ ] `apps/api/test/seats/add-section.int-spec.ts`: AC-29.1 to AC-29.6, all or nothing (FR-008), and AC-42.2 for the section and its seats (FR-011), as the plan lists them under "Tests"; with `INSERT ON seats` added in `apps/api/test/support/refused-commits.ts`
  - [ ] `apps/api/src/seats/row-label.spec.ts`: AC-29.1 for the labels
  - [ ] `apps/api/src/common/validation/validation-messages.spec.ts`: the new texts (AC-29.4)

  Then build:
  - [ ] `apps/api/src/common/validation/text-line.ts`: the rule for one line of plain text, with the length as a parameter, moved from `apps/api/src/events/events.schemas.ts`, which uses it (FR-003)
  - [ ] `apps/api/src/common/validation/validation-messages.ts` and `apps/api/src/common/errors/error-messages.ts`: the texts of the three new rules and the two new codes
  - [ ] `apps/api/src/seats/sections.schemas.ts`: the two forms with their limits (FR-003 to FR-005; plan, "Checking the request")
  - [ ] `apps/api/src/seats/row-label.ts`: the labels, moved from `apps/api/test/support/seats.ts`, which imports them (FR-006)
  - [ ] `apps/api/src/seats/sections.repository.ts`: the lock of the event, its names and its number of seats, and the inserts, which name the user and return how many seats there are (FR-006, FR-009 to FR-011; plan, "The seats" and "One section at a time for each event")
  - [ ] `apps/api/src/seats/sections.service.ts` and `organizer-section.ts`: `getOwn`, no standing section in an event sold by seat, one transaction with the isolation `ReadCommitted`, the name before the limits, and the answer (FR-001, FR-007 to FR-010)
  - [ ] `apps/api/src/seats/sections.controller.ts` and `seats.module.ts`: the operation with `@Roles('organizer')` and the ID from `@CurrentUser()` (FR-001, FR-002)

  Finish:
  - [ ] Measure SC-002 on the finished code, 10 runs each for a seated and a standing section, and write the numbers into the PR
  - [ ] `README.md`: how to add a section, between "Create an event" and "Publish an event", with the warning that it cannot be changed, and the status line (SC-001)
  - [ ] `docs/tasks.md`: set TASK-029 to `done`
  - [ ] Run the new and changed test files, `pnpm lint`, `pnpm format:check` and `pnpm typecheck` here, and leave the whole suite and the contract check to CI
  - [ ] Do "Check it yourself" by hand
