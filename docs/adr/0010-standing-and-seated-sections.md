# ADR 0010: Standing and seated sections

- **Status**: Accepted, with the spec of TASK-024
- **Date**: 2026-12-26
- **Feature**: [024-see-seat-map](../../specs/024-see-seat-map/plan.md), for every later story that adds, sells or shows sections
- **Constitution**: 2.2.0 → 2.3.0 (MINOR), Principle IV and the first sentence of the [constitution](../../.specify/memory/constitution.md), the vision, product guarantees and capabilities in [mission.md](../../specs/mission.md), and the features of Phase 1 in [roadmap.md](../../specs/roadmap.md). MINOR, because Principle IV keeps its meaning and now also covers standing places
- **Amends**: [ADR 0008](0008-selling-by-seat-or-by-section.md), which says that every order holds numbered seats

## Context

[ADR 0008](0008-selling-by-seat-or-by-section.md) lets an organizer sell an event by seat or by section. In both cases an order holds numbered seats. That leaves out the area in front of the stage at a concert, where people stand and nobody has a number.

On 2026-12-26 the owner decided:

- An event is still sold in one way, by seat or by section, never both.
- In an event sold by section, each section is **seated** or **standing**. In a seated section the platform assigns the seats.
- Buyers never see how many places are left.

This ADR decides how a standing place is stored. A standing section must never sell more places than it has, and that has to be as certain as it is for seats.

## Decision

- **`sections.seating_type` is `seated` or `standing`.** One event sold by section may have both. An event sold by seat has only seated sections; `seats` refuses a standing one when it is added.
- **Every standing place is a row in `seats`, without a row label and without a number.** An organizer who adds a standing section with 5,000 places gets 5,000 rows.
- **Everything after that is the same as for a seat**: the same states, the same lock on the row, and the same unique index that allows a seat in only one active order. One place can therefore not be sold twice, for the same reasons as a seat.
- **No seat has half a number**: it has a row label, a row position and a number, or none of the three. The code that adds a section takes care of that, not the database, because Prisma generates the migrations and cannot express a `CHECK`.
- **No answer shows a number for a standing place**, because there is none. An order names the section.

## Consequences

- No second mechanism against selling too much, and no second proof. The guarantee carries over to the variants of Phase 2, because they work on single seats too. How those variants pick free places is still open, for seated sections as well (ADR 0008).
- Standing places are interchangeable, so any free ones will do. The query that picks seats from the front row on works for them unchanged.
- **Only the rows say how many places a standing section has.** The database refuses a second seat A1, but it cannot see that a place without a number was added twice. So the section and all its seats are added in one transaction, nothing adds places to a section later, and TASK-029 tests the exact number.
- A buyer cannot tell from a standing ticket how many were sold before it. In a seated section, seats are given out from the front row on, so the seat number does hint at that.
- A standing section takes as many rows as it has places. The limits of the design stay: 50,000 for one event sold by section.
- That a standing section has only places without a number, and a seated one only numbered seats, is guarded by the code that adds a section (TASK-029), not by the database. If it were ever wrong, a place would have a wrong or missing label, and would still be sold only once.
- **Later stories change**, each in its own spec:

| Story                                          | What changes                                                                                                                                                                                                           |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hold a seat (TASK-026)                         | It sells only events sold by seat, which have no standing sections. But it designs the answer for an order, and a seat in an order must be allowed to have no row and no number                                        |
| Add a section of seats with a price (TASK-029) | Two forms: a seated section with its rows, a standing one with its number of places. Refuses a standing section in an event sold by seat                                                                               |
| See my orders (TASK-030)                       | Shows the answer that TASK-026 designs. Once TASK-035 is merged, it holds standing places too                                                                                                                          |
| Draw the layout of an event (TASK-031)         | Nothing new to store: a standing section gets an outline, like every section of an event sold by section                                                                                                               |
| Hold seats in a section (TASK-035)             | Takes any free places of a standing section. Its test with 100 customers runs for a seated and for a standing section, and it adds both to the contract check                                                          |
| Phases 2, 3, 4 and 6, in their designs         | How the other locking variants pick free places; how the web app shows a standing section, and how the editor adds one; the event `OrderCreated` and the order email, and later the ticket, without a row and a number |

## Alternatives considered

Tried on a throwaway Postgres 18 on a laptop, with 10 connections, which is what the API has. Each transaction held one place and wrote an order. The numbers only compare the options with each other.

- **A counter on the section** (`held + 1`, refused above the capacity): one row instead of thousands, and a `CHECK` refuses a count above the capacity. Rejected, because:
  - every order in the section waits for the same row: about 660 orders per second, against 3,530 with one row per place;
  - a mistake would sell too much without a trace. A cancellation that wrongly runs twice lowers the counter twice, and nothing in the database notices the extra sales. With rows, the second run can free a place that someone else holds by then, but the unique index still refuses to sell it again;
  - it is a second mechanism with its own proof, and Phase 2 would have to build each of its variants twice.
- **Adding up the orders of a section before each sale**: needs no counter, but two sales at the same moment both see the old sum. Preventing that takes a lock on the whole section, with the same queue, or a stricter isolation level, whose errors the design avoids.
- **Numbered places that are only shown as "standing"**: needs no new form of a seat. But the number means nothing, someone has to remember to hide it, and a visible one tells how many were sold.
- **A table of its own for standing places**: keeps the columns of `seats` complete, but doubles the lock, the unique index, and every query of an order.
