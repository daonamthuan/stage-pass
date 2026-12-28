# ADR 0011: An ID and four audit columns in every table

- **Status**: Accepted, with the spec of TASK-043
- **Date**: 2026-12-28
- **Feature**: [043-audit-columns](../../specs/043-audit-columns/plan.md), for every table from then on
- **Keeps**: [ADR 0009](0009-module-boundaries.md). No foreign key crosses a line of Phase 5

## Context

Until now, each story added only the columns that it used. So the tables differ: `users` has two times, `sessions` and `refresh_tokens` have one, and `events`, `sections` and `seats` have none. No table says who created or changed a row, so nobody can tell from the database who changed a role. The table that joins an order with its seats, which TASK-026 is about to add, would not even have an ID of its own.

On 2026-12-28 the owner decided:

- Every table has the same columns, tables that only join two others included.
- `created_by` and `updated_by` hold the ID of a user and are never empty. There is no column for a name, because accounts have none, and a copied email address would put personal data into every table.
- The first admin is created by itself.
- There is no real data yet, so rows that exist need no value.

## Decision

- **Every table has `id`, `created_at`, `created_by`, `updated_at` and `updated_by`.** `id` alone is the primary key. In a table that joins two others, the pair of their IDs gets a unique index instead. None of the five can be empty. [DB-TABLE-001](../coding-standards.md#db-table-001-every-table-has-an-id-and-four-audit-columns) is the rule, and a test reads the columns of every table from the database. [DB-WRITE-001](../coding-standards.md#db-write-001-the-prisma-client-fills-the-audit-columns) says how to write rows.
- **`created_by` and `updated_by` name the user on whose behalf a row was written.** A new row has the same user in both.
  - With an access token, it is the user whom the token names.
  - Without one, it is the account that the request is about: a new account is created by itself, and a login or a refresh is done by the account that it belongs to.
- **Neither has a foreign key, in any table**, not even in those that belong to accounts. So every table follows one rule, and Phase 5 finds none to remove.
- **One place fills them**: an extension of the Prisma client, which adds them to every write. It takes the user from the context of the request (`AsyncLocalStorage` of Node.js). An interceptor sets that context after the guards have checked the token. Code that runs without a token names the user with `runAs`. A transaction has the extension too, also when it is handed from one module to another.
- **A write without a known user fails.** So does a nested write, because Prisma does not pass those to an extension and `updated_by` would silently keep its old value.
- **The database has no default for the two**, so it refuses a row that got past the extension.

## Consequences

- **A job that runs by itself has no user.** The first is the end of a hold in Phase 2. The design of Phase 2 decides whose ID it writes, for example that of the customer whose order it is.
- **`updated_by` is not a proof of who it was.** When a stolen refresh token is used a second time, it names the owner of the account, because the API cannot know who sent it. The security events in the log stay the record of such cases.
- **It says who changed a row last, not what they changed or who came before.** A full history would be a feature of its own.
- **`created_by` does not replace `customer_id` and `organizer_id`.** Those say who owns the row and decide who may see it. They are often equal, but an admin or a job can create or change a row for someone else.
- **An ID can name an account that no longer exists.** A story that deletes accounts decides what happens to it, as for `organizer_id` (ADR 0009).
- **No answer of the API shows the columns** unless a spec asks for it.
- **SQL written by hand has to set the two itself.** This also holds for raw SQL in the code, which the extension does not see. Today no raw SQL in the API writes a row.
- **Adding 5,000 seats takes about half as long again**, 0.7 instead of 0.5 seconds, because every row is larger. TASK-029 has to measure its largest section with these columns.
- **Prisma 8 replaces client extensions with another mechanism.** An upgrade then has to rewrite this one file.

## Alternatives considered

- **Only the columns that a story uses**, as before: less to store. But every table is different, and the question "who did this?" comes up when it is too late to record it.
- **Every repository sets the columns itself**, with a shared function: easy to follow, and the compiler notices a missing `created_by`. It does not notice a missing `updated_by`, so a forgotten one would leave the wrong user in the row.
- **Triggers in the database**: also catch SQL written by hand. But Prisma cannot generate them ([DB-MIG-001](../coding-standards.md#db-mig-001-migrations-are-generated-by-prisma)), and the database does not know the user.
- **Empty when nobody is logged in**: then nobody could tell a forgotten value from a write without a user.
- **A fixed system account** for the first admin and for jobs: the owner wants the ID of a user in every row.
- **A name next to each ID**: readable without a second query. But it needs a name in every account first, and the copies become wrong when the name changes.
