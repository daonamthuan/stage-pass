# TASK-025: Create an event as a draft

**Input**: Design documents from `/specs/025-create-event/`

**Prerequisites**: spec.md, plan.md, contracts/openapi.yaml, and the [design of Phase 1](../../docs/design/phase-1.md). On `main` already: TASK-010 and TASK-023

**Tests**: Required. Every AC has at least one test whose name contains its code (constitution, Principle III).

**Gates**: no code before the owner has approved the spec (gate 1). Agents review the code before the owner does (gate 2). This task uses the role check of TASK-010 without changing it; the owner decides whether CodeRabbit reviews it too. After gate 1, commit and push to `feature/025` without asking; never merge unless asked.

**Goal**: Let an organizer bring an event into StagePass without anyone touching the database, and keep it hidden until they publish it.

**Done when**: An organizer creates a draft with one request, nobody can find it, and every other role is refused.

**Check it yourself**: set up and start the API as in the [README](../../README.md#get-started). The first line registers Ana. The second makes her an organizer in the local database, which is quicker here than creating an admin first. The third logs her in.

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:3000/auth/register -ContentType application/json -Body '{"email":"ana25@example.com","password":"correct-horse-1"}'
```

```powershell
docker compose exec postgres psql -U stagepass -d stagepass -c "UPDATE users SET role = 'organizer' WHERE email = 'ana25@example.com'"
```

```powershell
$login = Invoke-RestMethod -Method Post -Uri http://localhost:3000/auth/login -ContentType application/json -Body '{"email":"ana25@example.com","password":"correct-horse-1"}'
```

Ana creates an event. The answer has an ID, `status` is `draft`, and `startsAt` is 12:30 in UTC.

```powershell
$draft = Invoke-RestMethod -Method Post -Uri http://localhost:3000/events -Headers @{ Authorization = "Bearer $($login.accessToken)" } -ContentType application/json -Body '{"name":"Spring concert","venue":"Opera House","startsAt":"2099-05-01T19:30:00+07:00","sellingMode":"by_seat","maxSeatsPerOrder":4}'; $draft
```

Nobody can find it, not even Ana: 404 with `"code":"NOT_FOUND"`.

```powershell
curl.exe -i -H "Authorization: Bearer $($login.accessToken)" "http://localhost:3000/events/$($draft.id)"
```

- [ ] TASK-025 Create an event as a draft, in `apps/api/src/events/`

  Contract first:
  - [ ] `packages/contracts/openapi.yaml`: take over what [contracts/openapi.yaml](contracts/openapi.yaml) adds, `POST /events`, `CreateEventRequest`, `OrganizerEvent`, `EventStatus` and the text of the tag `events`; then generate and build the types

  Tests:
  - [ ] `apps/api/test/events/create-event.int-spec.ts`: AC-25.1 to AC-25.6, as the plan lists them under "Tests"
  - [ ] `apps/api/src/events/events.schemas.spec.ts`: AC-25.4 and AC-25.5 for every limit, with a fixed clock
  - [ ] `apps/api/src/common/validation/validation-messages.spec.ts`: a row for the text of a time

  Then build:
  - [ ] `apps/api/src/common/validation/validation-messages.ts`: the four new texts (FR-008; plan, "The rules for the input")
  - [ ] `apps/api/src/events/events.schemas.ts`: `CreateEventRequestSchema`, strict and tied to the contract (FR-001, FR-006, FR-007, FR-008)
  - [ ] `apps/api/src/events/organizer-event.ts`: the seven fields of the answer (plan, "An answer of its own")
  - [ ] `apps/api/src/events/events.repository.ts` and `events.service.ts`: `createDraft`, one insert that sets the status itself (FR-002, FR-003). FR-004 needs no new code, because the queries of TASK-023 ask for published events only
  - [ ] `apps/api/src/events/events.controller.ts`: `create` with `@Roles('organizer')` and the ID from `@CurrentUser()` (FR-002, FR-005)

  Finish:
  - [ ] `README.md`: how to create an event, after "Change a role", and the status line (SC-001)
  - [ ] `docs/tasks.md`: set TASK-025 to `done`
  - [ ] Run the new and changed test files, `pnpm lint`, `pnpm format:check` and `pnpm typecheck` here, and leave the whole suite and the contract check to CI
  - [ ] Do "Check it yourself" by hand
