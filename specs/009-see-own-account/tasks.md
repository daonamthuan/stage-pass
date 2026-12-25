# TASK-009: See your own account, and refuse calls without a token

**Input**: Design documents from `/specs/009-see-own-account/`

**Prerequisites**: spec.md, plan.md, contracts/openapi.yaml. On `main` already: TASK-008

**Tests**: Required. Every AC has at least one test whose name contains its code (constitution, Principle III).

**Gates**: no code before the owner has approved the spec (gate 1). Agents review the code before the owner does (gate 2). This task touches authentication, so CodeRabbit reviews it too. After gate 1, commit and push to `feature/009` without asking; never merge unless asked.

**Goal**: Know who is calling before anything is done in their name, and close every operation that nobody opened on purpose.

**Done when**: Logged-in users see their own account, everyone else gets the same refusal, and a new operation is closed until someone declares it public.

**Check it yourself**: set up and start the API as in the [README](../../README.md#get-started), and register `ana@example.com` as it shows. The first line logs in and prints nothing. The second answers 200 with the ID, the email and the role `customer`. The third answers 401 with `WWW-Authenticate: Bearer` and `"code":"UNAUTHORIZED"`.

```powershell
$login = Invoke-RestMethod -Method Post -Uri http://localhost:3000/auth/login -ContentType application/json -Body '{"email":"ana@example.com","password":"correct-horse-1"}'
```

```powershell
curl.exe -i -H "Authorization: Bearer $($login.accessToken)" http://localhost:3000/users/me
```

```powershell
curl.exe -i http://localhost:3000/users/me
```

- [ ] TASK-009 See your own account, and refuse calls without a token, in `apps/api/src/auth/`, `apps/api/src/common/access/` and `apps/api/src/users/`

  Contract first:
  - [ ] `packages/contracts/openapi.yaml`: take over [contracts/openapi.yaml](contracts/openapi.yaml), which adds `GET /users/me` and `bearerAuth`; then generate and build the types

  Tests (take them from `feature/002-impl` where they exist, and replace the old codes):
  - [ ] `apps/api/test/support/accounts.ts`: register, and log in
  - [ ] `apps/api/src/auth/tokens/access-token.service.spec.ts`: AC-09.3 for the expiry to the millisecond, the claims, the algorithms and the signature
  - [ ] `apps/api/test/auth/access-token.int-spec.ts`: AC-09.3, AC-09.5, AC-09.6 for a new operation, and AC-09.7 as its last test (FR-006, which needs no new code)
  - [ ] `apps/api/test/auth/public-operations.int-spec.ts`: AC-09.6 for the approved list, and the edge case without a database
  - [ ] `apps/api/test/users/current-user.int-spec.ts`: AC-09.1, AC-09.2, AC-09.4
  - [ ] `apps/api/test/errors.int-spec.ts` and `apps/api/test/errors-database.int-spec.ts`: `@Public()` on the operations of the tests

  Then build:
  - [ ] `apps/api/src/common/access/`: `authenticated-user.ts`, `public.decorator.ts` and `current-user.decorator.ts` (FR-002, FR-004; plan, "Where the parts live")
  - [ ] `apps/api/src/common/errors/`: headers in `problem.exception.ts` and `problem-details.filter.ts`, and `UnauthorizedException` (FR-005, FR-007; plan, "The answer to a refusal")
  - [ ] `apps/api/src/auth/tokens/access-token.service.ts`: `verify` (FR-003)
  - [ ] `apps/api/src/auth/access-token.guard.ts`, registered in `auth.module.ts` (FR-002, FR-003; plan, "From a request to the caller")
  - [ ] `apps/api/src/auth/auth.controller.ts` and `apps/api/src/health/health.controller.ts`: `@Public()` on the four operations (FR-002)
  - [ ] `apps/api/src/users/`: `users.controller.ts`, `users.service.ts`, `users.module.ts`, and `findById` in `users.repository.ts` (FR-001, FR-004)

  Finish:
  - [ ] `README.md`: how to see your own account, instead of "No operation asks for the tokens yet", and the status line (SC-001)
  - [ ] `docs/tasks.md`: set TASK-009 to `done`
  - [ ] Run `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, and `pnpm contract:check` against the running API
  - [ ] Do "Check it yourself" by hand
