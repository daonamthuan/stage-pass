# Feature Specification: US-42 Record who created and changed every row, and when

**Task**: TASK-042, on the branch `feature/042`

**Created**: 2026-12-28

**Status**: Draft

**Phase design**: [Phase 1](../../docs/design/phase-1.md). This story changes its tables (§2) and keeps its API rules (§5). Why the columns look like this is decided in [ADR 0011](../../docs/adr/0011-id-and-audit-columns-in-every-table.md).

**Input**: The owner asked at the review of "Hold a seat" (TASK-026) why the tables differ in their ID and in the columns that say who created a row and when. They decided that every table gets the same ones.

## Context

When something looks wrong in the data, the first questions are who did it and when. Today the database cannot answer them. Some tables have the time a row was created, some have none, and no table says who created or changed a row.

This story gives every table the same five columns: an ID, who created the row and when, and who changed it last and when. Each operation that writes a row names the user itself, and a forgotten user is noticed before the code reaches `main`.

Nothing changes for customers, organizers and admins. The columns are for the people who run and develop StagePass.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Record who created and changed every row, and when

As a developer who runs StagePass, I want every row to say who created it, who changed it last and when, so that I can find out how it got there without searching the logs.

**Independent Test**: Register an account, let an admin make it an organizer, and read its row: the account created itself, and the admin changed it last. Look at the tables: each has the same five columns.

**Acceptance Scenarios**:

"The audit columns" below are `created_at`, `created_by`, `updated_at` and `updated_by`. "My ID" is the ID of the account that my access token names.

1. **AC-42.1** **Given** a database with all migrations, **When** I look at any table of the application, **Then** its primary key is the single column `id`, and its last columns are the four audit columns, in the order above. Only a column that a later story adds to an existing table may stand behind them. None of the four can be empty, and `created_by` and `updated_by` have neither a default nor a foreign key. A table that a later story adds without them, or with another order, fails the tests, also one that only joins two others.
2. **AC-42.2** **Given** I am logged in, **When** a request of mine creates a row, such as an event, **Then** the row has my ID in `created_by` and `updated_by`, and the time of the request in `created_at` and `updated_at`. When two people create rows at the same moment, each row names the right one.
3. **AC-42.3** **Given** a row that someone else created, **When** a request of mine changes it, such as an admin who changes a role, **Then** `updated_by` has my ID and `updated_at` the time of the request, `created_by` and `created_at` are as before, and no other row has changed.
4. **AC-42.4** **Given** a request or a start of the API without an access token, **When** it writes a row, **Then** the row names the account that it is about: a new account and the first admin are created by themselves, and what a login or a refresh writes names the account that logs in or refreshes. This includes the end of a session whose refresh token was used twice.
5. **AC-42.5** **Given** code that creates a row without naming its user, also a row inside another write, **When** it runs, **Then** the write fails and nothing is stored.
6. **AC-42.6** **Given** code that changes a row without naming its user, also a row inside another write, **When** the lint check runs, **Then** it fails and names the place.
7. **AC-42.7** **Given** any operation of the API, **When** I call it, **Then** its answer has the same fields as before this story. No answer says who created or changed a row, or when.

### Edge Cases

- **An admin sets the role that the account already has**: nothing is written, so the audit columns stay as they are (AC-10.1).
- **A request is refused** after it changed something: everything is undone together, the audit columns included.
- **A refresh token is used a second time**, perhaps by a thief: the session names the owner of the account as the one who changed it last, because the API cannot know who sent the token. The security event in the log stays the record of this (AC-12.7).
- **Someone registers or logs in and also sends an access token**: those operations ignore the token, so the row names the account that is registered or logged in.
- **An access token of an account that no longer exists**: it works until it expires, as before, and its ID is stored.
- **Several instances of the API start with the same first admin**: one account is created, by itself (AC-11.4).
- **A database that already has rows**: the migration fails, because nobody can say who created those rows. Prisma does not undo the statements that ran before, so the database cannot be used any more. No such database has real data, so a developer empties the local one and starts again.
- **A later story adds a column to a table that exists**: Postgres always puts it behind the audit columns and cannot move a column. The model in the schema still lists it before them. The test of AC-42.1 leaves that column out, so that it still checks all four.
- **Code changes a row, and the lint check cannot see that the user is missing**, because the code builds the data in another place or uses `upsert` or SQL: the change is stored, and `updated_by` still has the user before. Neither the compiler nor the database notices it. No code writes that way today, and the review has to look for it.
- **SQL written by hand** has to give `created_by` and `updated_by`, otherwise the database refuses a new row. This also affects the lines that fill the local database in the task files of TASK-023 and TASK-024. Those files stay as they are.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: Every table of the application MUST have a single-column ID as its primary key and the four audit columns as its last ones, apart from a column that is added to it later. None of them can be empty. This includes later tables that join two others, whose pair of IDs MUST stay unique (AC-42.1).
- **FR-002**: A test MUST read the tables from the database and fail for one that lacks these columns, so that later tables follow without anyone remembering the rule (AC-42.1).
- **FR-003**: `created_by` and `updated_by` MUST hold the ID of a user. The ID MUST come from the verified access token, and nothing else in the request may choose another one (AC-42.2, AC-42.3).
- **FR-004**: Without an access token, they MUST name the account that the write is about (AC-42.4).
- **FR-005**: The code that writes a row MUST name the user in the same place, so that a reader sees it there. A new row names them in `created_by` and `updated_by`, and a change names them in `updated_by` and leaves `created_by` alone (AC-42.2, AC-42.3).
- **FR-006**: A new row without a user MUST be refused, both by the type check and when it is written (AC-42.5).
- **FR-007**: The lint check MUST refuse a change without a user, because the compiler and the database cannot notice it (AC-42.6).
- **FR-008**: No foreign key may lead from an audit column to the accounts (AC-42.1).
- **FR-009**: The API contract MUST NOT change (AC-42.7).

### Key Entities

- **Every entity**: gets the audit columns. The user in `created_by` never changes, and `updated_by` names only the last one.
- **Organizer of an event**: stays. It says whose event it is and who may change it, not who wrote the row.

## Success Criteria _(mandatory)_

- **SC-001**: On a developer's machine, reading the seat map of an event with 5,000 seats takes at most a quarter longer than before.
- **SC-002**: For any row, a developer finds out who created it, who changed it last and when with one look at that row.

## Out of Scope

- **A history of all changes.** The columns name only the first and the last user.
- **Names or email addresses** next to the IDs. Accounts have no name, and the owner decided against copying the email address.
- **Whose ID a job writes that runs by itself**, such as the end of a hold. There is no such job before Phase 2, whose design decides it.
- **Showing the columns to anyone** through the API or on a screen.
- **The tables of later stories.** "Hold a seat" (TASK-026) creates the tables of orders and TASK-031 that of layouts. Both follow the rule, and the design of Phase 1 already lists the columns.
- **Publishing an event** (TASK-027), which is merged after this story and changes an event.
- **How fast a seat is held** with the new columns. TASK-026 measures it, because nobody can hold a seat before.

## Assumptions

- The owner decided on 2026-12-28, in the chat: the columns, that every table gets them, that `created_by` and `updated_by` hold the ID of a user and cannot be empty, that the first admin is created by itself, and that rows that exist need no value.
- They decided on 2026-12-29 that the audit columns are always the last ones of a table, so that a table is easy to read in a database tool.
- They decided on 2026-12-30 that each operation names the user itself, because this is the easiest to read. An earlier version of this story filled the columns out of sight. [ADR 0011](../../docs/adr/0011-id-and-audit-columns-in-every-table.md#alternatives-considered) compares the ways.
- What the owner said about the first admin also holds for an account that someone registers, and for the sessions and refresh tokens of an account.
- The owner decided on the same day that this story is merged before "Publish an event" (TASK-027) and "Hold a seat" (TASK-026). So the tables here are those of accounts, sessions, refresh tokens, events, sections and seats.
- The owner decided on 2026-12-29 that this story also moves each model of the Prisma schema into a file of its own, because it changes every model anyway. The move changes neither the database nor what anyone can do, so it has no AC. The [plan](plan.md#one-schema-file-for-each-model) describes it.
