# TASK-048: Refuse changes once the session has ended

**Input**: Design documents from `/specs/048-refuse-ended-session/`

**Prerequisites**: spec.md, plan.md, contracts/openapi.yaml. On `main` already: TASK-020

**Tests**: Required. Every AC has at least one test whose name contains its code (constitution, Principle III).

**Gates**: no code before the owner has approved the spec (gate 1). Agents review the code before the owner does (gate 2). This task touches authentication, so CodeRabbit reviews it too; ask the owner before posting `@coderabbitai review`. After gate 1, commit and push to `feature/048` without asking; never merge unless asked.

**Goal**: A token that is left after a logout can do no harm.

**Done when**: After a session has ended, nobody can hold seats, create or publish an event, or change a role with its access token. Reading still works until the token expires, and other sessions go on.

**Check it yourself**: set up and start the API as in the [README](../../README.md#get-started). There is no new migration. Register an account and log in:

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:3000/auth/register -ContentType application/json -Body '{"email":"ana48@example.com","password":"correct-horse-1"}'
```

```powershell
$login = Invoke-RestMethod -Method Post -Uri http://localhost:3000/auth/login -ContentType application/json -Body '{"email":"ana48@example.com","password":"correct-horse-1"}'
```

Ask to hold a seat of an event that does not exist: 404. The request got past the check of the session.

```powershell
'{"eventId":"6f1f0c5e-0b1c-4c55-9b6e-2f3d1f0a7c11","seatIds":["0d9a3a52-7a41-4f0b-8a55-0a4f3f1f9d22"]}' | curl.exe -i -H "Content-Type: application/json" -H "Authorization: Bearer $($login.accessToken)" --data "@-" http://localhost:3000/orders
```

Log out everywhere: 204. Then run the line above again: 401 with `"code":"UNAUTHORIZED"`.

```powershell
curl.exe -i -X POST -H "Authorization: Bearer $($login.accessToken)" http://localhost:3000/auth/logout-all
```

Reading still works with the same token: 200 with the account.

```powershell
curl.exe -i -H "Authorization: Bearer $($login.accessToken)" http://localhost:3000/users/me
```

- [ ] TASK-048 Refuse changes once the session has ended, in `apps/api/src/auth/`

  Contract first:
  - [ ] `packages/contracts/openapi.yaml`: take over the descriptions that [contracts/openapi.yaml](contracts/openapi.yaml) changes; then generate and build the types

  Tests:
  - [ ] `apps/api/test/support/operations.ts`: move `operationsOf` here from `apps/api/test/auth/public-operations.int-spec.ts`, which then uses it
  - [ ] `apps/api/test/support/booking.ts`: `createCaller` stores the session that its token names
  - [ ] `apps/api/test/auth/open-session.int-spec.ts`: AC-48.1 to AC-48.5, SC-001 and SC-002, as the plan lists them
  - [ ] `apps/api/test/auth/roles.int-spec.ts`: a public operation that needs an open session by mistake stays closed
  - [ ] `apps/api/test/users/change-role.int-spec.ts`: the token of a deleted admin gets 401 (plan, "What changes for a deleted admin")

  Then build:
  - [ ] `apps/api/src/auth/sessions/sessions.repository.ts`: `isOpen`, with the rule that refreshing uses (FR-001)
  - [ ] `apps/api/src/common/access/requires-open-session.decorator.ts`: `@RequiresOpenSession()`
  - [ ] `apps/api/src/auth/open-session.guard.ts` and `auth.module.ts`: the guard, after `RolesGuard`, with the 401 of a token that is not valid (FR-001, FR-002, FR-003; plan, "From an access token to a change")
  - [ ] `apps/api/src/booking/orders.controller.ts`, `apps/api/src/events/events.controller.ts` and `apps/api/src/users/users.controller.ts`: the decorator on the operations of the plan, and on every change that has reached `main` since (FR-001, FR-004, FR-005; plan, "Which operations")

  Finish:
  - [ ] `README.md`: what an access token can still do after logging out, on one device and everywhere, and the status line
  - [ ] `docs/tasks.md`: set TASK-048 to `done`
  - [ ] Run the new and changed test files and those of `booking`, `events` and `users`, `pnpm lint`, `pnpm format:check` and `pnpm typecheck` here, and leave the whole suite and the contract check to CI
  - [ ] Do "Check it yourself" by hand
