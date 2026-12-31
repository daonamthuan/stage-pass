# StagePass — Coding Standards

> Referenced by the [constitution](../.specify/memory/constitution.md) quality gates. All code in this repository follows these rules. Lint and format checks enforce them in CI.
>
> **Status:** the ESLint and Prettier configs described in [§7 Tooling](#7-tooling) are created in **Phase 0** with the monorepo skeleton (see [roadmap](../specs/roadmap.md#phase-0--foundation--v010)). From then on they apply to all code, including generated code.

Each rule has an ID, a severity and an **Enforced by** line:

- an ESLint rule, which fails CI
- Prettier, which also fails CI (`format:check`)
- **Review**, checked by the `staff-reviewer` agent and the owner, and by CodeRabbit for risky tasks

Severities:

- **CRITICAL**: a security risk; it blocks merge
- **REQUIRED**: must follow
- **RECOMMENDED**: follow unless there is a stated reason not to

Rule IDs are stable. Removed IDs are not reused.

## Table of Contents

- [1. Naming](#1-naming)
- [2. Style and Types](#2-style-and-types)
- [3. Comments](#3-comments)
- [4. Usage and Correctness](#4-usage-and-correctness)
- [5. Security](#5-security)
- [6. Clean Code and Architecture](#6-clean-code-and-architecture)
- [7. Tooling](#7-tooling)

---

## 1. Naming

### [TS-NAMING-001] Use camelCase for variables and functions

- **Severity**: REQUIRED
- **Enforced by**: `@typescript-eslint/naming-convention`
  ```typescript
  // Bad
  const first_name = 'John';
  // Good
  const firstName = 'John';
  ```

### [TS-NAMING-002] Use meaningful names

- **Severity**: REQUIRED
- **Enforced by**: Review
- **Description**: Names describe what a thing is or does. Single letters are allowed only as short loop indexes or in tiny lambdas (`(a, b) => a - b`).
  ```typescript
  // Bad
  const d = 600;
  // Good
  const holdTtlSeconds = 600;
  ```

### [TS-NAMING-003] Avoid overly long names

- **Severity**: RECOMMENDED
- **Enforced by**: Review
  ```typescript
  // Bad
  const theSeatThatTheCustomerIsCurrentlyHolding = seat;
  // Good
  const heldSeat = seat;
  ```

### [TS-NAMING-004] No leading underscores

- **Severity**: REQUIRED
- **Enforced by**: `@typescript-eslint/naming-convention`
- **Description**: Do not prefix names with `_`. Mark private members with `private` or `#`. **The one exception:** an intentionally unused parameter, e.g. `(_req, res) => …`.
  ```typescript
  // Bad
  private _cache = new Map();
  // Good
  private readonly cache = new Map();
  ```

### ~~[TS-NAMING-005]~~ Removed

Hungarian prefixes (`strName`) duplicate what TypeScript types already say.

### [TS-NAMING-006] No unclear abbreviations

- **Severity**: REQUIRED
- **Enforced by**: Review
- **Description**: Avoid abbreviations that are not widely understood. Common ones like `id`, `url`, `dto`, `db`, `repo` and `ttl` are fine.
  ```typescript
  // Bad
  const cstOrdQty = 2;
  // Good
  const customerOrderQuantity = 2;
  ```

### [TS-NAMING-007] Module-level constants use UPPER_SNAKE_CASE

- **Severity**: REQUIRED
- **Enforced by**: `@typescript-eslint/naming-convention` (allows it), Review (requires it)
- **Description**: Fixed configuration values declared at module level use UPPER_SNAKE_CASE. Local `const` bindings inside functions stay camelCase.
  ```typescript
  // Good
  const SEAT_HOLD_TTL_MS = 10 * 60 * 1000;

  function hold(): void {
    const expiresAt = Date.now() + SEAT_HOLD_TTL_MS; // local: camelCase
  }
  ```

### [TS-NAMING-008] Booleans use a verb prefix

- **Severity**: REQUIRED
- **Enforced by**: `@typescript-eslint/naming-convention`
- **Description**: Boolean variables and properties start with `is`, `has`, `should`, `can`, `did` or `will`.
  ```typescript
  const isAvailable = true;
  const hasPaid = false;
  const canRelease = order.status === OrderStatus.held;
  ```

### [TS-NAMING-009] Use `const` / `let`, never `var`

- **Severity**: REQUIRED
- **Enforced by**: `no-var`, `prefer-const`
- **Description**: Use `const` by default. Use `let` only when the binding is reassigned.

### [TS-NAMING-010] Avoid reserved words and shadowing globals

- **Severity**: REQUIRED
- **Enforced by**: TypeScript compiler, Review
  ```typescript
  // Bad
  const name = 'x'; // shadows window.name in the browser
  // Good
  const eventName = 'x';
  ```

### [TS-NAMING-011] Types use PascalCase

- **Severity**: REQUIRED
- **Enforced by**: `@typescript-eslint/naming-convention`
- **Description**: Classes, interfaces, type aliases, enums and React components use PascalCase. Enum members use PascalCase or UPPER_SNAKE_CASE.
  ```typescript
  class SeatHoldService {}
  interface OrderCreatedEvent {}
  enum OrderStatus {
    Pending,
    Held,
    Paid,
  }
  ```

### [TS-NAMING-012] Name an injected dependency after its class

- **Severity**: REQUIRED
- **Enforced by**: `no-restricted-syntax` (the ending of services and repositories), Review
- **Description**: The name is the class name in camelCase, with `Repo` for `Repository`, so that a service, a repository and the rows they return never share a name. **The exceptions** have one meaning everywhere: `prisma`, `logger` (`PinoLogger`), `reflector` and `config`.
  ```typescript
  // Bad
  constructor(
    private readonly events: EventsService,
    private readonly seats: SeatsRepository,
  ) {}
  // Good
  constructor(
    private readonly eventsService: EventsService,
    private readonly seatsRepo: SeatsRepository,
  ) {}
  ```

## 2. Style and Types

### [TS-STYLE-001] Formatting is Prettier's job

- **Severity**: REQUIRED
- **Enforced by**: Prettier
- **Description**: Single quotes, semicolons, trailing commas, 2-space indentation and a print width of 100 (see [§7](#prettier)). Don't argue about formatting in review; run `pnpm format`.

### [TS-STYLE-002] Explicit types on exported functions

- **Severity**: REQUIRED
- **Enforced by**: `@typescript-eslint/explicit-module-boundary-types`
- **Description**: Exported functions and public methods declare parameter and return types. Inside a function, inferred types are fine.
  ```typescript
  // Bad
  export function calculateTotal(price, quantity) { … }
  // Good
  export function calculateTotal(price: number, quantity: number): number { … }
  ```

### [TS-STYLE-003] async/await over callbacks and `.then` chains

- **Severity**: REQUIRED
- **Enforced by**: Review, `@typescript-eslint/promise-function-async`
  ```typescript
  // Bad
  fetchOrder(id).then((order) => pay(order)).then(() => …);
  // Good
  const order = await fetchOrder(id);
  await pay(order);
  ```

### [TS-STYLE-004] Validate at the boundary, trust types inside

- **Severity**: REQUIRED
- **Enforced by**: `@typescript-eslint/no-unnecessary-condition`, Review
- **Description**: External data (HTTP bodies, Kafka messages, env vars) is parsed with Zod or a NestJS validation pipe where it enters the system. Inside, the types are trusted. Use `?.` and `??` where a value really is optional, not "just in case".
  ```typescript
  // Bad
  const city = user?.address?.city ?? ''; // address is not optional in the type
  // Good
  const body = CreateOrderSchema.parse(req.body);
  ```

### [TS-STYLE-005] Use interfaces for object shapes

- **Severity**: RECOMMENDED
- **Enforced by**: `@typescript-eslint/consistent-type-definitions`
- **Description**: Use `interface` for object shapes. Use `type` for unions, intersections and mapped types.
  ```typescript
  interface Seat {
    id: string;
    row: string;
    number: number;
  }
  type SeatStatus = 'available' | 'held' | 'sold';
  ```

### [TS-STYLE-006] Type-only imports

- **Severity**: REQUIRED
- **Enforced by**: `@typescript-eslint/consistent-type-imports`
  ```typescript
  import type { Order } from './order';
  ```

### [TS-STYLE-007] Sorted imports and exports

- **Severity**: REQUIRED
- **Enforced by**: `simple-import-sort/imports`, `simple-import-sort/exports` (auto-fixable)

## 3. Comments

### [TS-DOC-001] Comment only what is complex or easy to misread

- **Severity**: REQUIRED
- **Enforced by**: Review
- **Description**: Write no comment on code that a developer who knows the stack understands by reading it, not even in tests. Write one where both are true:
  1. The logic is complex, or a developer who knows the stack could easily misread it. Code that looks redundant or wrong but is right belongs here.
  2. Getting it wrong does real harm, such as a security hole, a secret or personal data in the log, lost or wrong data, a seat sold twice, an outage, or a test that can no longer fail.
- **How to write it**: Say why the code is like this or what breaks without it, not what it does. One line where possible, at most three, right at the code. The full story goes in `plan.md` or an ADR.
- **No reason for a comment, unless both are true**: what a name, a type or a test title already says, what a decorator, a constant or a test helper is for, the usual behaviour of the framework or a library, a "Control:" note in a test, or a summary at the top of a file.
  ```typescript
  // Bad: easy to understand, and no harm if someone misreads it
  /** Tests override it with an in-memory stream. */
  export const LOG_DESTINATION = Symbol('LOG_DESTINATION');

  // Good: returning early without a hash looks like a harmless shortcut, but is a security hole
  /** Without a hash it does the same work, so the time does not show who has an account. */
  async verify(hash: string | undefined, password: string): Promise<boolean> { … }
  ```
- **Lint exceptions**: Their reasons go in `eslint.config.mjs`, not in `eslint-disable` comments.

### ~~[TS-DOC-002]~~ Removed

The screen-name comments came from a Japanese-language project and don't apply here. The OpenAPI `operationId` and the spec AC codes already link code to requirements.

## 4. Usage and Correctness

### [TS-LINT-001] No `console`, use the logger

- **Severity**: REQUIRED
- **Enforced by**: `no-console` (off in `scripts/**`)
- **Description**: Log through Pino so every line is structured and carries the correlation ID (NFR-04).
  ```typescript
  // Bad
  console.log(`Order ${orderId} paid`);
  // Good
  this.logger.info({ orderId }, 'order paid');
  ```

### [TS-LINT-002] Semicolons

- **Severity**: REQUIRED
- **Enforced by**: Prettier (`semi: true`)

### [TS-LINT-003] No `debugger`

- **Severity**: REQUIRED
- **Enforced by**: `no-debugger`

### [TS-LINT-004] No `any`

- **Severity**: REQUIRED
- **Enforced by**: `@typescript-eslint/no-explicit-any`, `@typescript-eslint/no-unsafe-*`
- **Description**: Use a real type. If a value really is unknown, type it as `unknown` and narrow it (Zod, type guards).
  ```typescript
  // Bad
  function handle(message: any) { … }
  // Good
  function handle(message: unknown): void {
    const event = OrderCreatedSchema.parse(message);
  }
  ```

### [TS-LINT-005] Strict equality

- **Severity**: REQUIRED
- **Enforced by**: `eqeqeq` (`smart`: `== null` is allowed)

### [TS-LINT-006] Import only what you need

- **Severity**: RECOMMENDED
- **Enforced by**: Review
  ```typescript
  // Bad
  import * as _ from 'radash';
  // Good
  import { group } from 'radash';
  ```

### [TS-LINT-007] Always use braces

- **Severity**: REQUIRED
- **Enforced by**: `curly`

### [TS-ASYNC-001] No floating promises

- **Severity**: REQUIRED
- **Enforced by**: `@typescript-eslint/no-floating-promises`, `no-misused-promises`, `await-thenable`, `return-await`
- **Description**: Every promise is awaited, returned, or explicitly handed off with `void`. A dropped promise in a saga step or the outbox relay silently loses an event.
  ```typescript
  // Bad
  this.outbox.publish(event);
  // Good
  await this.outbox.publish(event);
  ```

### [TS-STATE-001] Exhaustive switches over states

- **Severity**: REQUIRED
- **Enforced by**: `@typescript-eslint/switch-exhaustiveness-check`
- **Description**: A `switch` over an order, seat or payment status handles every member. A catch-all `default` is not allowed to hide a missing case (constitution Principle VI).
  ```typescript
  switch (order.status) {
    case OrderStatus.pending: …
    case OrderStatus.held: …
    case OrderStatus.paid: …
    case OrderStatus.confirmed: …
    case OrderStatus.expired: …
    case OrderStatus.cancelled: …
  }
  ```

### [TS-STATE-002] Use the generated enums, not strings

- **Severity**: REQUIRED
- **Enforced by**: Review
- **Description**: A value of a Prisma enum is written as the constant that Prisma generates, in comparisons, writes, filters and decorators. The reader sees which enum it belongs to, and every use can be found. Raw SQL and test data keep strings.
  ```typescript
  // Bad
  if (sellingMode === 'by_seat') { … }
  // Good
  if (sellingMode === SellingMode.by_seat) { … }
  ```

### [DB-MIG-001] Migrations are generated by Prisma

- **Severity**: REQUIRED
- **Enforced by**: Review
- **Description**: Change the schema in `apps/api/prisma/schema/` and let Prisma write `migration.sql`. Never write or change its SQL by hand. A rule that the schema cannot express, such as a `CHECK`, does not go into the database: the module that writes the rows enforces it, with a test. A unique index with a condition does not need SQL either: `@@unique([seatId], where: { releasedAt: null })`, with the preview feature `partialIndexes`. If the generated SQL would lose data, as it does for a renamed column, keep the old column name with `@map`, or change the schema in several steps. The schema has one file per model, named after it, with the enums in the file of the model that uses them.

### [DB-TABLE-001] Every table has an ID and four audit columns

- **Severity**: REQUIRED
- **Enforced by**: the integration test `audit-columns.int-spec.ts`, Review
- **Description**: Every table has the columns below, also one that only joins two others ([ADR 0011](adr/0011-id-and-audit-columns-in-every-table.md)). `id` alone is the primary key. In a table that joins two others, the pair of their IDs gets `@@unique`. Neither column for a user has a foreign key. `id` stands first, and the four audit columns are always the last fields of the model and the last columns of its table, in this order. Postgres puts a column that is added to an existing table behind them. List it before them in the model, and let the test leave it out, so that it still checks all four.
  ```prisma
  id        String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  // the columns and relations of the model
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz
  createdBy String   @map("created_by") @db.Uuid
  updatedAt DateTime @default(now()) @updatedAt @map("updated_at") @db.Timestamptz
  updatedBy String   @map("updated_by") @db.Uuid
  ```

### [DB-WRITE-001] Every write names its user

- **Severity**: REQUIRED
- **Enforced by**: the type check and the database for a new row, `no-restricted-syntax` for a change, Review for what they cannot see
- **Description**: The code that writes a row names the user there ([ADR 0011](adr/0011-id-and-audit-columns-in-every-table.md)). A new row gets `createdBy` and `updatedBy`. A change gets `updatedBy` and never `createdBy`. Prisma and the database fill the two times.
  - **With an access token**, the user is the one whom the token names. **Without one**, such as at a login, it is the account that the write is about. Never take the ID from the rest of the request.
  - **Rows inside another write** name the user too.
  - **Look closely at `upsert`, at a `data` that is built in another place or cast, and at raw SQL.** The lint rule does not see a missing user there. Raw SQL that changes rows also sets `updated_at`.
  - **No answer of the API shows the columns** unless a spec asks for it.
  ```typescript
  // Bad: the row keeps the user before
  await tx.user.update({ where: { id }, data: { role } });
  // Good
  await tx.user.update({ where: { id }, data: { role, updatedBy: adminId } });

  // Good: a new row
  await tx.refreshToken.create({
    data: { sessionId, tokenDigest, createdBy: userId, updatedBy: userId },
  });
  ```

### [TS-TEST-001] Test names carry AC codes

- **Severity**: REQUIRED
- **Enforced by**: Review, `/speckit-analyze`
- **Description**: See constitution Principle III, e.g. `it('AC-07.2: only one of 100 concurrent holds succeeds', …)`. `.only` is never committed (`jest/no-focused-tests`, `playwright/no-focused-test`).

### [TS-TEST-002] Four test types

- **Severity**: REQUIRED
- **Enforced by**: Jest `testRegex` per project, Playwright `testMatch`, Review
- **Description**: StagePass has exactly four types of test. The file suffix decides which runner picks a test up, so unit tests stay fast and need no Docker. The repository-check type was added by feature `001` ([ADR 0002](adr/0002-repository-check-test-type.md)).

| Type                 | What it tests                                                                                                                                                                                                        | Tools                                                         | File                                                 | From    |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ---------------------------------------------------- | ------- |
| **Unit**             | One backend class or function (service, guard, state machine), with its dependencies faked                                                                                                                           | Jest                                                          | `apps/api/src/**/*.spec.ts`, next to the source file | Phase 0 |
| **Integration**      | The API: HTTP request in, response and database state out                                                                                                                                                            | Jest + Supertest + Testcontainers (real Postgres/Redis/Kafka) | `apps/api/test/**/*.int-spec.ts`                     | Phase 0 |
| **E2E**              | A user flow through the frontend and the API together, in a real browser                                                                                                                                             | Playwright                                                    | `apps/web/e2e/**/*.e2e.ts`                           | Phase 3 |
| **Repository check** | The repository and its tooling: runs real commands (quality gates on fixtures, workspace and compose commands, a smoke request to the built web app) and checks repository files (workflow, templates, line endings) | Jest, child processes                                         | `tests/repo/**/*.check.ts`                           | Phase 0 |

Notes:

- NestJS's generator names Supertest tests `*.e2e-spec.ts`. In StagePass they are **integration** tests: rename them to `*.int-spec.ts`.
- Concurrency and saga ACs (e.g. 100 parallel holds) are integration tests, never unit tests with mocks (constitution Principle III).
- Repository checks never test product behaviour: an API behaviour belongs in a unit or integration test, a user flow in an E2E test. They run after the other tests (`pnpm test` runs `turbo run test`, then `pnpm run test:repo`), because some of them run Turborepo themselves. Their deliberate-violation fixtures live in `tests/repo/fixtures/` and are excluded from the real lint, format, typecheck and test runs.
- Load tests (k6, from Phase 2) are benchmarks, not one of the four test types.

## 5. Security

### [SEC-DB-001] Parameterized queries only

- **Severity**: CRITICAL
- **Enforced by**: `no-restricted-syntax` (bans `$queryRawUnsafe` and `$executeRawUnsafe`)
- **Description**: Use Prisma's query API or its tagged `$queryRaw` template, which parameterizes values. Never build SQL by string concatenation.
  ```typescript
  // Bad
  await prisma.$queryRawUnsafe(`SELECT * FROM seats WHERE id = '${seatId}'`);
  // Good
  await prisma.$queryRaw`SELECT * FROM seats WHERE id = ${seatId} FOR UPDATE`;
  ```

### [SEC-API-001] Rate limiting

- **Severity**: REQUIRED on public endpoints
- **Enforced by**: Review
- **Description**: Public endpoints are rate-limited per user and per IP through Redis (see [tech-stack §2](../specs/tech-stack.md#2-what-redis-is-used-for)).

### [SEC-LOG-001] Structured logging, no secrets or PII

- **Severity**: REQUIRED
- **Enforced by**: Review
- **Description**: Log with Pino as JSON. Never log passwords, tokens, payment data or full personal data. Configure Pino `redact` for known sensitive paths. Give every log call that carries an error its own text (`logger.error({ err }, 'Seat hold failed')`): without one, Pino copies the error's message into `msg`, past the serializer that hides quoted data.

### [SEC-XSS-001] No raw HTML

- **Severity**: CRITICAL
- **Enforced by**: `react/no-danger`
- **Description**: React escapes output by default. Don't use `dangerouslySetInnerHTML`. If rich text is ever needed, sanitize it, and record that in the feature's `plan.md`.

### [SEC-FILE-001] No user input in file paths or redirect URLs

- **Severity**: CRITICAL
- **Enforced by**: Review
- **Description**: Map user input to known values (IDs, allow-lists) instead of using it as a path or URL (path traversal, open redirect).
  ```typescript
  // Bad
  res.redirect(req.query.returnUrl);
  // Good
  res.redirect(resolveReturnUrl(req.query.returnTo)); // allow-listed keys only
  ```

### [SEC-DATA-001] Hash passwords, protect sensitive data

- **Severity**: CRITICAL
- **Enforced by**: Review
- **Description**: Passwords are hashed with **argon2id** (19 MiB memory, 2 iterations, parallelism 1, PHC string format), chosen by feature 002 in [ADR 0004](adr/0004-authentication-tokens-and-password-hashing.md). Raise the parameters through a new ADR; never lower them. Other sensitive data is encrypted at rest or not stored. Card data is never stored; the payment provider holds it.

### [SEC-INPUT-001] Validate all external input

- **Severity**: CRITICAL
- **Enforced by**: Review
- **Description**: HTTP bodies, query params, headers, Kafka messages and env vars are validated against a schema (Zod or DTO + `ValidationPipe` with `whitelist: true`) before use.

### [SEC-EVAL-001] No dynamic code execution

- **Severity**: CRITICAL
- **Enforced by**: `no-eval`, `no-implied-eval`, `no-new-func`

### [SEC-SECRET-001] No secrets in code

- **Severity**: CRITICAL
- **Enforced by**: Review (see the constitution's Security and Configuration section)

## 6. Clean Code and Architecture

- **[CLEAN-DRY] Don't Repeat Yourself.** Extract duplicated logic into a shared function or module. _Enforced by: Review._
- **[CLEAN-KISS] Keep It Simple.** Prefer the simplest code that meets the ACs (constitution Principle IX). _Enforced by: Review._
- **[CLEAN-YAGNI] You Aren't Gonna Need It.** No unused parameters, dead code or speculative fields. _Enforced by: `@typescript-eslint/no-unused-vars`, Review._
- **[CLEAN-SRP] Single Responsibility.** REQUIRED. A function does one thing; a name with "And" (`validateAndSave`) is a hint to split it. Keep business logic out of controllers and React components. _Enforced by: Review._
- **[CLEAN-FUNC-SIZE] Function size and complexity.** REQUIRED. Break long or hard-to-scan functions into named steps; about 20 lines is the target. _Enforced by: `max-lines-per-function` (warn above 50), `complexity` (warn above 10)._
- **[CLEAN-PARAMS] Parameter object.** REQUIRED. A function or method with more than 3 parameters takes one object instead: `fn(a, b, c, d)` becomes `fn({ a, b, c, d })`. Constructors are exempt because NestJS injects dependencies through them. _Enforced by: `no-restricted-syntax`._
- **[CLEAN-NESTING] Early return.** RECOMMENDED. Use guard clauses instead of nesting more than 3 levels deep. _Enforced by: `max-depth` (warn above 3)._
- **[CLEAN-IMMUTABLE] Don't mutate parameters.** REQUIRED. _Enforced by: `no-param-reassign` (`props: true`)._

## 7. Tooling

These files are created in **Phase 0** at the repository root, with pnpm devDependencies and the root `package.json` scripts. App-level configs (`apps/web`) extend the root config and do not replace it.

### Prettier

`prettier.config.mjs`:

```js
/** @type {import('prettier').Config} */
export default {
  semi: true,
  singleQuote: true,
  trailingComma: 'all',
  arrowParens: 'always',
  tabWidth: 2,
  printWidth: 100,
  quoteProps: 'consistent',
  endOfLine: 'lf',
};
```

`.prettierignore` covers:

- `node_modules`, `dist`, `.next`, `.turbo`, `coverage`
- `pnpm-lock.yaml`
- `CHANGELOG.md` (owned by release-please)
- generated contract types and clients, and the Prisma client
- `tests/repo/fixtures/` (deliberate violations used by repository checks, see TS-TEST-002)
- `.specify/` and `.claude/` (vendored by Spec Kit)

### ESLint

`eslint.config.mjs` (flat config, ESLint 9 or later; checked on ESLint 10).

DevDependencies:

- `eslint`, `@eslint/js`, `typescript-eslint`
- `eslint-config-prettier`, `eslint-plugin-simple-import-sort`
- `eslint-plugin-jest`
- `globals`
- for `apps/web`: `@next/eslint-plugin-next`, `eslint-plugin-react`, `eslint-plugin-react-hooks`

```js
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import jest from 'eslint-plugin-jest';
import simpleImportSort from 'eslint-plugin-simple-import-sort';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const MAX_PARAMS = 3;
const tooManyParams = `[params.length>${MAX_PARAMS}]`;

const change = '/^(update|updateMany|updateManyAndReturn)$/';
const withoutUser = ':not(:has(> Property[key.name="updatedBy"]))';
const changeWithoutUser = `:matches(CallExpression[callee.property.name=${change}], Property[key.name=${change}], Property[key.name=${change}] > ArrayExpression) > ObjectExpression > Property[key.name="data"] > ObjectExpression${withoutUser}`;
// Inside another write, Prisma also takes `update: { … }` without `data`. In an upsert, it stands next to `create`.
const shortChangeWithoutUser = `ObjectExpression:not(:has(> Property[key.name="create"])) > Property[key.name="update"] > ObjectExpression:not(:has(> Property[key.name="data"]))${withoutUser}`;

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.next/**',
      '**/.turbo/**',
      '**/coverage/**',
      '**/generated/**',
      'tests/repo/fixtures/**', // deliberate violations, see TS-TEST-002
      '.specify/**',
      '.claude/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
      globals: { ...globals.node },
    },
    plugins: { 'simple-import-sort': simpleImportSort },
    rules: {
      // Imports
      'simple-import-sort/imports': 'error',
      'simple-import-sort/exports': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',

      // Types
      '@typescript-eslint/explicit-module-boundary-types': 'error',
      '@typescript-eslint/consistent-type-definitions': ['error', 'interface'],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],

      // Async correctness (TS-ASYNC-001)
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/return-await': ['error', 'in-try-catch'],
      '@typescript-eslint/promise-function-async': 'error',

      // State machines (TS-STATE-001)
      '@typescript-eslint/switch-exhaustiveness-check': [
        'error',
        { considerDefaultExhaustiveForUnions: false, requireDefaultForNonUnion: true },
      ],

      // Naming (TS-NAMING-*)
      '@typescript-eslint/naming-convention': [
        'error',
        { selector: 'default', format: ['camelCase'], leadingUnderscore: 'forbid' },
        { selector: 'parameter', format: ['camelCase'], leadingUnderscore: 'allow' },
        { selector: 'variable', format: ['camelCase', 'UPPER_CASE', 'PascalCase'] },
        {
          selector: 'variable',
          types: ['boolean'],
          format: ['PascalCase'],
          prefix: ['is', 'has', 'should', 'can', 'did', 'will'],
        },
        { selector: 'typeLike', format: ['PascalCase'] },
        { selector: 'enumMember', format: ['PascalCase', 'UPPER_CASE'] },
        { selector: 'import', format: null },
        // Environment variables
        { selector: 'objectLiteralProperty', format: ['camelCase', 'UPPER_CASE'] },
        // HTTP headers, Kafka header keys and similar external names
        { selector: 'objectLiteralProperty', modifiers: ['requiresQuotes'], format: null },
        // node-postgres option
        {
          selector: 'objectLiteralProperty',
          filter: { regex: '^query_timeout$', match: true },
          format: null,
        },
      ],

      // General
      'no-console': 'error',
      'no-debugger': 'error',
      'eqeqeq': ['error', 'smart'],
      'no-var': 'error',
      'prefer-const': 'error',
      'object-shorthand': 'error',
      'no-param-reassign': ['error', { props: true }],
      'no-eval': 'error',
      'no-new-func': 'error',
      '@typescript-eslint/no-implied-eval': 'error',

      // NestJS has classes with the same names, whose message would not reach the client (ADR 0005)
      'no-restricted-imports': [
        'error',
        {
          name: '@nestjs/common',
          importNames: [
            'BadRequestException',
            'UnauthorizedException',
            'ForbiddenException',
            'NotFoundException',
            'ConflictException',
            'PayloadTooLargeException',
            'ServiceUnavailableException',
          ],
          message: 'Import it from common/errors/problem.exception.js instead.',
        },
      ],

      // Clean code (warnings)
      'max-depth': ['warn', 3],
      'complexity': ['warn', 10],
      'max-lines-per-function': ['warn', { max: 50, skipBlankLines: true, skipComments: true }],

      // CLEAN-PARAMS, SEC-DB-001, DB-WRITE-001 and TS-NAMING-012
      'no-restricted-syntax': [
        'error',
        {
          selector: `FunctionDeclaration${tooManyParams}, ArrowFunctionExpression${tooManyParams}, MethodDefinition[kind!='constructor'] > FunctionExpression${tooManyParams}`,
          message: `More than ${MAX_PARAMS} parameters: use a parameter object (CLEAN-PARAMS).`,
        },
        {
          selector: 'MemberExpression[property.name=/^\\$(queryRawUnsafe|executeRawUnsafe)$/]',
          message: 'Use the tagged $queryRaw / $executeRaw template instead (SEC-DB-001).',
        },
        {
          // Prisma makes updatedBy optional in a change, so the compiler accepts one without it.
          selector: `${changeWithoutUser}, ${shortChangeWithoutUser}`,
          message: 'Name the user who changes the row in updatedBy (DB-WRITE-001).',
        },
        {
          selector:
            'TSParameterProperty > Identifier[typeAnnotation.typeAnnotation.typeName.name=/Repository$/]:not([name=/Repo$/])',
          message: 'Name an injected repository after its class, ending in Repo (TS-NAMING-012).',
        },
        {
          selector:
            'TSParameterProperty > Identifier[typeAnnotation.typeAnnotation.typeName.name=/^(?!Prisma).*Service$/]:not([name=/Service$/])',
          message: 'Name an injected service after its class, ending in Service (TS-NAMING-012).',
        },
      ],
    },
  },
  {
    // NestJS types its options as a class but documents plain objects; the rule has no allowlist.
    files: ['apps/api/src/main.ts', 'apps/api/src/common/http/app-options.ts'],
    rules: { '@typescript-eslint/no-unsafe-class-instance-assignment': 'off' },
  },
  {
    // NestJS modules are decorated empty classes.
    files: ['**/*.module.ts'],
    rules: { '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }] },
  },
  {
    // Unit, integration and repository-check tests (Jest), see TS-TEST-002.
    files: [
      '**/*.spec.ts',
      '**/*.int-spec.ts',
      '**/*.check.ts',
      '**/test/**/*.ts',
      'tests/repo/**/*.ts',
    ],
    ...jest.configs['flat/recommended'],
    rules: {
      ...jest.configs['flat/recommended'].rules,
      'jest/no-focused-tests': 'error',
      'jest/valid-title': 'error',
      'jest/expect-expect': [
        'warn',
        { assertFunctionNames: ['expect', 'expectProblem', 'expectSuccess'] },
      ],
      '@typescript-eslint/unbound-method': 'off',
      'jest/unbound-method': 'error',
      '@typescript-eslint/no-unsafe-assignment': 'warn',
      '@typescript-eslint/no-unsafe-member-access': 'warn',
      'max-lines-per-function': 'off',
    },
  },
  {
    files: ['scripts/**', '**/*.config.{js,mjs,cjs,ts}'],
    rules: { 'no-console': 'off' },
  },
  {
    files: ['**/*.{js,mjs,cjs}'],
    ...tseslint.configs.disableTypeChecked,
  },
  prettier, // turns off rules that conflict with Prettier
  // eslint-config-prettier also disables `curly`; 'all' is safe with Prettier, so turn it back on.
  { rules: { curly: ['error', 'all'] } },
);
```

`apps/web/eslint.config.mjs` extends the root config. It adds:

- `@next/eslint-plugin-next` (`core-web-vitals`)
- `eslint-plugin-react-hooks` (`recommended`)
- `react/no-danger: 'error'`
- browser globals

It also allows PascalCase for functions (React components).

When Playwright arrives in Phase 3, `apps/web/eslint.config.mjs` also adds `eslint-plugin-playwright` for `e2e/**/*.e2e.ts`:

```js
{
  files: ['e2e/**/*.e2e.ts'],
  ...playwright.configs['flat/recommended'],
  rules: {
    ...playwright.configs['flat/recommended'].rules,
    'playwright/no-focused-test': 'error', // no committed test.only
    'max-lines-per-function': 'off',
  },
},
```

`playwright/missing-playwright-await` (in `recommended`) catches un-awaited page actions and assertions, a common cause of flaky e2e tests.

### Other Phase 0 files

- `tsconfig` used for tests: list `"types": ["node", "jest"]`. TypeScript 6 no longer loads `@types/*` packages automatically. Without this, the Jest globals (`describe`, `it`, `expect`) are untyped and the type-checked lint rules fail on every test.
- `.editorconfig`: UTF-8, LF, 2 spaces, final newline, trim trailing whitespace.
- `.gitattributes`: `* text=auto eol=lf`, so Prettier's `endOfLine: 'lf'` doesn't fail on Windows checkouts.
- `.vscode/extensions.json`: recommends `dbaeumer.vscode-eslint` and `esbenp.prettier-vscode`.
- Root scripts:
  - `lint`: `eslint .`
  - `lint:fix`: `eslint . --fix`
  - `format`: `prettier --write .`
  - `format:check`: `prettier --check .`
- CI runs `lint` and `format:check` on every PR.
