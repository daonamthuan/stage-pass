# StagePass

Online ticketing platform for live events, with numbered seats and standing sections — fair, fast and trustworthy, even in the first minutes of a sold-out on-sale.

> Status: Phase 0 (foundation). The workspace, local infrastructure, API skeleton with health checks, and CI quality gates are in place. Visitors can register an account, log in, stay logged in, log out on one or all devices and see their own account, an operator can create the first admin, admins can change roles, organizers can create events as drafts, add sections of seats with a price and publish them, everyone can browse upcoming events and see the seat map of each one, and customers can hold several seats at once.

## Prerequisites

- **Node.js 26** (`.nvmrc` and `.node-version` say `26`; with nvm: `nvm install 26`, then `nvm use 26`)
- **pnpm 12**: `npm install -g pnpm@12` (Node 26 no longer bundles Corepack)
- **Docker** with Docker Compose, for the local database, the integration tests and the contract check

The install stops on the wrong Node major instead of half-installing. On Node 22 it prints:

```text
Error: ERR_PNPM_UNSUPPORTED_ENGINE
  × Unsupported engine for <repo>: wanted: {"node":">=26 <27"} (current: {"node":"22.22.2","pnpm":"12.26.0"})
```

Switch to Node 26 and run the install again.

## Get started

```powershell
pnpm install
Copy-Item .env.example .env
Copy-Item apps/api/.env.example apps/api/.env
pnpm infra:up
pnpm db:deploy
pnpm build
```

The migrate step creates the database tables. Run it again whenever a pull brings a new migration: without it, the API starts and registering or logging in answers with a 500.

The migration `audit_columns` fails on a local database that already has rows, because nobody can say who created them, and the database cannot be used after that. Empty it once. **This deletes everything in it**, and asks before it does so:

```powershell
pnpm --filter @stagepass/api run prisma migrate reset
```

Set `JWT_ACCESS_SECRET` in `apps/api/.env`, also if the file is from before there was a login. It signs access tokens and needs at least 32 characters; the placeholder is too short on purpose, and the API does not start with it. This prints a value:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

Then start the apps, each in its own terminal:

```powershell
pnpm --filter @stagepass/api start
```

```powershell
pnpm --filter @stagepass/web start
```

- API: http://localhost:3000/health/live and http://localhost:3000/health/ready
- Web: http://localhost:3001

[quickstart.md](specs/001-monorepo-foundation/quickstart.md) walks through every step with the expected results.

### Register an account

```powershell
'{"email":"ana@example.com","password":"correct-horse-1"}' | curl.exe -i -H "Content-Type: application/json" --data "@-" http://localhost:3000/auth/register
```

The API answers 201 with the ID, email and role of the new account. The same email again gets 409 with `"code":"EMAIL_ALREADY_REGISTERED"`.

### Log in

```powershell
'{"email":"ana@example.com","password":"correct-horse-1"}' | curl.exe -i -H "Content-Type: application/json" --data "@-" http://localhost:3000/auth/login
```

The API answers 200 with an access token for 15 minutes, a refresh token, and the time the session of 7 days ends. A wrong password and an email without an account both get 401 with `"code":"INVALID_CREDENTIALS"`.

### See your own account

Every operation except the health checks, registering, logging in, refreshing, logging out on one device, browsing events and seeing their seat maps needs the access token, as `Authorization: Bearer <token>`. The first line logs in and keeps the answer:

```powershell
$login = Invoke-RestMethod -Method Post -Uri http://localhost:3000/auth/login -ContentType application/json -Body '{"email":"ana@example.com","password":"correct-horse-1"}'
```

```powershell
curl.exe -i -H "Authorization: Bearer $($login.accessToken)" http://localhost:3000/users/me
```

The API answers 200 with the ID, email and role of the account. Without a token, or with one that is wrong or older than 15 minutes, it answers 401 with `"code":"UNAUTHORIZED"`.

### Stay logged in

An access token works for 15 minutes. The refresh token gets new tokens without the password, for up to 7 days after the login. With `$login` from above:

```powershell
($login = Invoke-RestMethod -Method Post -Uri http://localhost:3000/auth/refresh -ContentType application/json -Body (@{ refreshToken = $login.refreshToken } | ConvertTo-Json))
```

The API answers 200 with the same fields as a login, and `$login` now holds the new tokens, so you can run the line again. Each refresh token works once. Using one a second time gets 401 with `"code":"INVALID_REFRESH_TOKEN"` and ends the session, also for its newest token: log in again.

### Log out

Logging out ends the session of the refresh token. With `$login` from above:

```powershell
@{ refreshToken = $login.refreshToken } | ConvertTo-Json -Compress | curl.exe -i -H "Content-Type: application/json" --data "@-" http://localhost:3000/auth/logout
```

The API answers 204, also if there is no session to end. After that, no refresh token of this session works, and other logins of the account go on. The access token works until it expires, so an app forgets it.

### Log out on all devices

This ends every session of the account, also the one that asks. It needs an access token, so log in again first with the `$login = …` line above:

```powershell
curl.exe -i -X POST -H "Authorization: Bearer $($login.accessToken)" http://localhost:3000/auth/logout-all
```

The API answers 204, also if there is no session to end. After that, no refresh token from before works, on any device. Access tokens work until they expire, at most 15 minutes.

### Create the first admin

Everyone who registers is a customer. For an admin, add both lines to `apps/api/.env`, with your own password of 8 to 128 characters, and restart the API. It does not start with this placeholder:

```dotenv
INITIAL_ADMIN_EMAIL='admin@example.com'
INITIAL_ADMIN_PASSWORD='change'
```

The log says `Initial admin created`, and you can log in. Keep the single quotes around the password: without them, a `#` cuts off the rest without a warning. A single quote cannot be part of it.

- **A later start never changes an account.** Another password here does not reset the old one, and a customer who already has the email stays a customer; the log then has a warning.
- **Another email creates another admin**, and the first one stays. So look twice at the address before you start.
- **If the database cannot be used**, the API starts without the admin and logs an error. Start it again once the database works.
- **You can remove both lines** after the first start. The account stays.

### Change a role

An account is a `customer`, an `organizer` or an `admin`, and only an admin can change that. Run the `$login = …` line above again, with the email and password of the admin. Then change the role of another account. Its ID is in the answer to its registration, and `/users/me` shows it too:

```powershell
'{"role":"organizer"}' | curl.exe -i -X PUT -H "Content-Type: application/json" -H "Authorization: Bearer $($login.accessToken)" --data "@-" http://localhost:3000/users/<id>/role
```

The API answers 200 with the account and its new role, which counts from its next login or refresh on. Everyone who is no admin gets 403 with `"code":"FORBIDDEN"`. The only admin cannot give up the role: 409 with `"code":"LAST_ADMIN"`.

### Create an event

Only an organizer can create an event. Give an account that role as above, and run the `$login = …` line again with its email and password:

```powershell
'{"name":"Spring concert","venue":"Opera House","startsAt":"2099-05-01T19:30:00+07:00","sellingMode":"by_seat","maxSeatsPerOrder":4}' | curl.exe -i -H "Content-Type: application/json" -H "Authorization: Bearer $($login.accessToken)" --data "@-" http://localhost:3000/events
```

For a name or a venue with accents, run this line first. Without it, Windows PowerShell 5.1 sends a `?` in place of every such letter:

```powershell
$OutputEncoding = [Text.UTF8Encoding]::new($false)
```

The API answers 201 with the event. It is a draft until you publish it: nobody can find it, not even you, so keep the ID from this answer. The start time needs an offset from UTC, such as `+07:00` or `Z`, and `sellingMode` is `by_seat` or `by_section`. None of these details can be changed later.

### Add a section of seats

Check the name, the price and the rows first: a section cannot be changed or removed later. Only the organizer of the event can add one, before or after publishing it, with the ID from above. `rows` is the number of seats in each row, the front row first:

```powershell
'{"name":"Stalls","price":900000,"seatingType":"seated","rows":[20,20,22]}' | curl.exe -i -H "Content-Type: application/json" -H "Authorization: Bearer $($login.accessToken)" --data "@-" http://localhost:3000/events/<id>/sections
```

The API answers 201 with the section and its `seatCount`, here 62, and creates the seats A1 to C22. The price is in VND for each seat. In an event sold `by_section`, a section can also be standing, with a number of places instead of rows: `"seatingType":"standing","places":3000`. A section has at most 10,000 seats; more get 400 with `"code":"VALIDATION_FAILED"`. An event has at most 200 sections, and 5,000 seats if it is sold `by_seat` or 50,000 if it is sold `by_section`; a section that would pass one of these limits gets 409 with `"code":"EVENT_LIMIT_REACHED"`. The same request again gets 409 with `"code":"SECTION_NAME_TAKEN"`: the section exists, with all its seats.

### Publish an event

Look at the details of the draft once more first: a published event cannot be changed, withdrawn or made a draft again. Only its organizer can publish it, with the ID from above:

```powershell
curl.exe -i -X POST -H "Authorization: Bearer $($login.accessToken)" http://localhost:3000/events/<id>/publish
```

The API answers 200 with the event, whose `status` is now `published`. Everyone finds it at http://localhost:3000/events until it starts, and by its ID also after that. The same request again changes nothing. The event of another organizer gets 404 with `"code":"NOT_FOUND"`, as if it did not exist.

## Environment files

| File                                  | Read by        | Holds                                                                                                                                                   |
| ------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.env` (copy of `.env.example`)       | Docker Compose | `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT`                                                                                    |
| `apps/api/.env` (copy of its example) | the API        | `DATABASE_URL`, `API_PORT`, `LOG_LEVEL`, `NODE_ENV`, `JWT_ACCESS_SECRET`; optional, both or neither: `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_PASSWORD` |

Only the `.env.example` files are committed; never commit a real `.env`. Variables already set in the environment win over the file, so CI needs no `.env`. The API refuses to start and names each missing or invalid variable.

**Port 5432 already in use?** Change it in both files: `POSTGRES_PORT` in `.env`, and the port inside `DATABASE_URL` in `apps/api/.env`. Then run `pnpm infra:up` again.

## Commands

All run from the repository root.

| Command                                             | Does                                                                                 |
| --------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `pnpm infra:up`                                     | start Postgres (Docker Compose) and wait until it is ready                           |
| `pnpm infra:down`                                   | stop it (the data volume is kept)                                                    |
| `pnpm db:deploy`                                    | run the migrations that the local database does not have yet                         |
| `pnpm db:migrate --name <name>`                     | write the SQL for a changed schema, without running it                               |
| `pnpm build`                                        | build every package (cached: unchanged packages are not rebuilt)                     |
| `pnpm test`                                         | unit and integration tests, then the repository checks (needs Docker)                |
| `pnpm lint`                                         | ESLint with the coding-standards rules (run `pnpm build` first, for generated types) |
| `pnpm format:check`                                 | Prettier check (`pnpm format` fixes)                                                 |
| `pnpm typecheck`                                    | TypeScript, every package                                                            |
| `pnpm contract:check`                               | Schemathesis against a running API (default http://localhost:3000; needs Docker)     |
| `pnpm --filter @stagepass/api run prisma <command>` | Prisma CLI with `apps/api/.env` loaded                                               |

After `pnpm db:migrate`, read the new `migration.sql`, then run `pnpm db:deploy` and `pnpm generate`. Do this before you write the next migration: `pnpm db:migrate` first runs every older one that is still waiting.

`pnpm contract:check` registers accounts, so point it at an API whose database you can throw away.

CI runs `lint`, `format`, `typecheck`, `test` and `contract` as five separate required checks on every pull request.

## Documentation

- [Constitution](.specify/memory/constitution.md) — principles, quality gates and governance
- [Mission](specs/mission.md) — vision, roles, NFRs, guiding principles
- [Tech stack](specs/tech-stack.md) — technology choices, mandatory patterns, conventions
- [Roadmap](specs/roadmap.md) — phases and architecture migration
- [Coding standards](docs/coding-standards.md) — naming, style, security and clean-code rules, plus the ESLint/Prettier setup
- [ADRs](docs/adr/) — architectural decisions

## How we work

The project follows Spec-Driven Development: the work is listed as numbered tasks in [docs/tasks.md](docs/tasks.md), and every story goes through `spec.md → plan.md → tasks.md → code + tests` under `specs/NNN-short-name/`. See [CLAUDE.md](CLAUDE.md) for the workflow, Definition of Ready / Done and conventions.
