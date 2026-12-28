# ADR 0011: An ID and four audit columns in every table

- **Status**: Accepted, with the spec of TASK-042
- **Date**: 2026-12-28
- **Feature**: [042-audit-columns](../../specs/042-audit-columns/plan.md), for every table from then on
- **Keeps**: [ADR 0009](0009-module-boundaries.md). No foreign key crosses a line of Phase 5

## Context

Until now, each story added only the columns that it used. So the tables differ: `users` has two times, `sessions` and `refresh_tokens` have one, and `events`, `sections` and `seats` have none. No table says who created or changed a row, so nobody can tell from the database who changed a role. The table that joins an order with its seats, which TASK-026 is about to add, would not even have an ID of its own.

On 2026-12-28 the owner decided:

- Every table has the same columns, tables that only join two others included.
- `created_by` and `updated_by` hold the ID of a user and are never empty. There is no column for a name, because accounts have none, and a copied email address would put personal data into every table.
- The first admin is created by itself.
- There is no real data yet, so rows that exist need no value.

On 2026-12-29 they added that these four columns are always the last ones of a table, so that it is easy to read in a database tool. On 2026-12-30 they decided that the code that writes a row names the user itself, because this is the easiest to read.

## Decision

- **Every table has `id`, `created_at`, `created_by`, `updated_at` and `updated_by`.** `id` alone is the primary key. In a table that joins two others, the pair of their IDs gets a unique index instead. None of the five can be empty. `id` is the first column, and the other four are the last ones, in this order. [DB-TABLE-001](../coding-standards.md#db-table-001-every-table-has-an-id-and-four-audit-columns) is the rule, and a test reads the columns of every table from the database. [DB-WRITE-001](../coding-standards.md#db-write-001-every-write-names-its-user) says how to write rows.
- **`created_by` and `updated_by` name the user on whose behalf a row was written.** A new row has the same user in both.
  - With an access token, it is the user whom the token names.
  - Without one, it is the account that the request is about: a new account is created by itself, and a login or a refresh is done by the account that it belongs to.
- **Neither has a foreign key, in any table**, not even in those that belong to accounts. So every table follows one rule, and Phase 5 finds none to remove.
- **The code that writes a row names the user there.** A new row gets `createdBy` and `updatedBy`, a change gets `updatedBy`. The ID reaches the repository as a parameter, like every other value.
- **A new row without a user is refused** three times: by the type check, by Prisma before it asks the database, and by the database. Neither column has a default.
- **A change without a user is found by a lint rule.** Prisma makes every column optional in a change, so neither the compiler nor the database can notice it, and the row would keep the user before.

## Consequences

- **The same two lines stand at every new row.** That is the price of seeing the user where the row is written.
- **Three kinds of change get past the lint rule**: `upsert`, a `data` that is built in another place, and SQL. No code writes rows that way today. The review looks for them.
- **A module that gets a transaction from another one also gets the ID of the user.**
- **A job that runs by itself has no user.** The first is the end of a hold in Phase 2. The design of Phase 2 decides whose ID it writes, for example that of the customer whose order it is.
- **A column that is added to a table later stands behind the four in the database.** Postgres cannot insert or move a column. Only dropping the four and adding them again would move them back, which loses their values. In the schema file they stay last.
- **`updated_by` is not a proof of who it was.** When a stolen refresh token is used a second time, it names the owner of the account, because the API cannot know who sent it. The security events in the log stay the record of such cases.
- **It says who changed a row last, not what they changed or who came before.** A full history would be a feature of its own.
- **`created_by` does not replace `customer_id` and `organizer_id`.** Those say who owns the row and decide who may see it. They are often equal, but an admin or a job can create or change a row for someone else.
- **An ID can name an account that no longer exists.** A story that deletes accounts decides what happens to it, as for `organizer_id` (ADR 0009).
- **No answer of the API shows the columns** unless a spec asks for it.
- **SQL written by hand has to set the two itself**, and `updated_at` when it changes a row. Today no raw SQL in the API writes a row.
- **Adding 5,000 seats takes about half as long again**, 0.7 instead of 0.5 seconds, because every row is larger. TASK-029 has to measure its largest section with these columns.

## Alternatives considered

- **Only the columns that a story uses**, as before: less to store. But every table is different, and the question "who did this?" comes up when it is too late to record it.
- **An extension of the Prisma client that fills the columns, with the user in `AsyncLocalStorage`**: no write has to name the user, and one without a user fails. It was built for this story first. But the user takes a way that no reader sees, a login or a job has to set it by hand, and rows inside another write cannot be filled. Prisma 8 also replaces client extensions with another mechanism.
- **A Prisma client for each user**, which fills the columns: shows the user at every write, and a write without one fails. But it still needs the extension, and every write needs the right client.
- **A service of NestJS for each request** that knows the user: NestJS would build every service and repository again for each request, and a job has no request.
- **A shared function** that returns the columns: saves one line at each new row, and a reader has to look it up.
- **Triggers in the database**: also catch SQL written by hand. But Prisma cannot generate them ([DB-MIG-001](../coding-standards.md#db-mig-001-migrations-are-generated-by-prisma)), and every write would need a transaction that first tells the database who the user is.
- **Only a review for a forgotten `updated_by`**, without the lint rule: one rule less. But a forgotten one leaves no trace in the data.
- **Empty when nobody is logged in**: then nobody could tell a forgotten value from a write without a user.
- **A fixed system account** for the first admin and for jobs: the owner wants the ID of a user in every row.
- **A name next to each ID**: readable without a second query. But it needs a name in every account first, and the copies become wrong when the name changes.
