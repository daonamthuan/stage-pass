# TASK-027: Publish an event

**Input**: Design documents from `/specs/027-publish-event/`

**Prerequisites**: spec.md, plan.md, contracts/openapi.yaml, and the [design of Phase 1](../../docs/design/phase-1.md). On `main` already: TASK-012, TASK-023, TASK-025 and TASK-042

**Tests**: Required. Every AC has at least one test whose name contains its code (constitution, Principle III).

**Gates**: no code before the owner has approved the spec (gate 1). Agents review the code before the owner does (gate 2). This is a risky task, because it adds the check "this event is mine", so CodeRabbit reviews it too, after the owner has agreed to start it. After gate 1, commit and push to `feature/027` without asking; never merge unless asked.

**Goal**: Let an organizer show a prepared event to everyone, without anyone touching the database.

**Done when**: An organizer publishes their own draft with one request and everyone finds it, and nobody else can publish it.

**Check it yourself**: set up and start the API as in the [README](../../README.md#get-started). The first line registers Ana. The second makes her an organizer in the local database, which is quicker here than creating an admin first. The third logs her in.

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:3000/auth/register -ContentType application/json -Body '{"email":"ana27@example.com","password":"correct-horse-1"}'
```

```powershell
docker compose exec postgres psql -U stagepass -d stagepass -c "UPDATE users SET role = 'organizer', updated_by = id, updated_at = now() WHERE email = 'ana27@example.com'"
```

```powershell
$login = Invoke-RestMethod -Method Post -Uri http://localhost:3000/auth/login -ContentType application/json -Body '{"email":"ana27@example.com","password":"correct-horse-1"}'
```

Ana creates an event. `status` is `draft`.

```powershell
$draft = Invoke-RestMethod -Method Post -Uri http://localhost:3000/events -Headers @{ Authorization = "Bearer $($login.accessToken)" } -ContentType application/json -Body '{"name":"Spring concert","venue":"Opera House","startsAt":"2099-05-01T19:30:00+07:00","sellingMode":"by_seat","maxSeatsPerOrder":4}'; $draft
```

She publishes it. The answer is the same event, and `status` is `published`. Run the line again: nothing changes.

```powershell
Invoke-RestMethod -Method Post -Uri "http://localhost:3000/events/$($draft.id)/publish" -Headers @{ Authorization = "Bearer $($login.accessToken)" }
```

Everyone finds it without logging in.

```powershell
(Invoke-RestMethod -Uri "http://localhost:3000/events?limit=100").items | Where-Object id -eq $draft.id
```

- [x] TASK-027 Publish an event, in `apps/api/src/events/`

  Contract first:
  - [x] `packages/contracts/openapi.yaml`: take over what [contracts/openapi.yaml](contracts/openapi.yaml) changes, `POST /events/{eventId}/publish` and the texts of the tag `events`, of `POST /events` and of the answer `InvalidParameters`; then generate and build the types

  Tests:
  - [x] `apps/api/test/events/publish-event.int-spec.ts`: AC-27.1 to AC-27.5, and AC-42.3 for this change (FR-003), as the plan lists them under "Tests"
  - [x] `apps/api/src/events/event-status.spec.ts`: AC-27.1 and AC-27.2 for every pair of states

  Then build:
  - [x] `apps/api/src/events/event-status.ts`: `assertStatusChange` with the table of the design (FR-007; plan, "The status of an event")
  - [x] `apps/api/src/events/events.repository.ts`: `findOwn` with the ID and the organizer in one query (FR-005), and `changeStatus`, whose update names the user and the status that was read (FR-003, FR-004)
  - [x] `apps/api/src/events/events.service.ts`: `getOwn`, which later stories call too, and `publish` (FR-001, FR-004, FR-005, FR-009). FR-002 and FR-008 need no code: the queries of TASK-023 and TASK-024 find every published event, and nothing here looks at sections or the start time
  - [x] `apps/api/src/events/events.controller.ts`: `publish` with `@Roles('organizer')`, the ID from `@CurrentUser()` and status 200 (FR-005, FR-006)

  Finish:
  - [x] `README.md`: how to publish an event, after "Create an event", and the status line (SC-001)
  - [x] `docs/tasks.md`: set TASK-027 to `done`
  - [x] Run the new and changed test files, `pnpm lint`, `pnpm format:check` and `pnpm typecheck` here, and leave the whole suite and the contract check to CI
  - [x] Do "Check it yourself" by hand
