# ADR 0009: Boundaries between the modules of the monolith

- **Status**: Accepted, with the spec of TASK-023
- **Date**: 2026-12-25
- **Feature**: [023-browse-events](../../specs/023-browse-events/plan.md), for every story of Phase 1

## Context

Phase 1 adds the modules `events`, `seats`, `booking` and `layouts` to the API. Phase 5 splits the monolith into services with one database each ([roadmap](../../specs/roadmap.md)). In one application with one database, nothing stops a module from reading the table of another or from pointing a foreign key at it, and every such shortcut would have to be found and undone in Phase 5.

The [design of Phase 1](../design/phase-1.md#1-modules-and-tables) says which module owns which table. This ADR records the rules that keep it that way.

## Decision

- **A table is read and written only by the module that owns it.** Other modules call its service. A module exports its service and never its repository, so NestJS refuses to inject the repository anywhere else.
- **No foreign key crosses a line along which Phase 5 splits.** The lines run between accounts, `events`, and the group of `seats`, `booking` and `layouts`. Inside a group, foreign keys are normal. Across a line, a column holds the ID, and its comment or name says what it points to, such as `organizer_id`.
- **Calls go in one direction**: `seats`, `booking` and `layouts` ask `events`; `events` asks nobody.
- **Accounts are one group**: `auth` uses the repository of `users`. Both stay together in Phase 5, whose design decides which service owns them.

## Consequences

- An event can name an organizer who does not exist. The ID comes from the access token when the event is created, and nothing deletes accounts yet. A story that deletes accounts has to decide what happens to their events.
- Data of two groups cannot be joined in one query. A list that needs both asks twice.
- `seats` and `booking` may change together in one transaction, because they stay in one service.
- **NestJS enforces only a part of this.** It refuses to inject the repository of another module. But every module that uses the database gets the same `PrismaService`, which reaches all tables. That a module leaves the tables of others alone, and that no foreign key crosses a line, is guarded by review.

## Alternatives considered

- **Foreign keys everywhere, removed in Phase 5**: the database would guard more until then, but the code would come to rely on it, for example on an error for an unknown organizer, and Phase 5 would have to replace that under load.
- **One database schema for each module**: makes the boundary visible in Postgres, but Prisma and the migrations get more complex, and it does not stop a query across schemas.
- **A lint rule** against imports between modules, or against `prisma.<table>` outside the module that owns it: would guard what NestJS does not. It can be added when a review finds the first violation.
