# ADR 0008: Selling by seat or by section, with a layout for each event

- **Status**: Accepted, with the [design of Phase 1](../design/phase-1.md). Amended by [ADR 0010](0010-standing-and-seated-sections.md): a section of an event sold by section is seated or standing, so not every order holds numbered seats any more. It also measured that a counter is not faster, as the alternatives below assume
- **Date**: 2026-12-24
- **Constitution**: 2.1.3 → 2.2.0 (MINOR), the sentence on the UI in Principle IX, the vision, roles, capabilities and non-goals in [mission.md](../../specs/mission.md), and the features of Phases 1 and 3 in [roadmap.md](../../specs/roadmap.md). MINOR, because Principle IX keeps its meaning (simple design, cut scope, minimal UI) and only allows one more group of screens

## Context

The mission said that fans pick exact seats. That fits a theatre. For an event with tens of thousands of seats, a map with every seat is slow to load and hard to use on a phone, and most fans there care about the section and the price.

It also left open what a seat map looks like. Rooms differ: rows are curved or have different lengths, and an arena has the stage in the middle. A fixed set of shapes would not fit.

A free shape has to be drawn by someone. The roadmap gave organizers no screens, and Principle IX kept the UI to the purchase flow, so they would have had to write coordinates by hand.

## Decision

- **The organizer decides for each event how it is sold.**
  - **By seat**: customers pick exact seats on the map.
  - **By section**: customers choose a section and a number of seats, and the platform picks the seats from the front row on. Customers see only whether a section still has seats, never how many.
- **Every order holds numbered seats**, whichever way the event is sold. Both ways share the same tables, the same row locks and the same unique index, so NFR-01 is proven in the same way for both.
- **Every event can have its own layout, in any shape**: an outline for each section and, when the event is sold by seat, a position for each seat. It is a drawing only: seats, prices and availability never depend on it, and an event can be sold without one.
- **Organizers draw it in the web app, in Phase 3.** They get the screens for that and no more: create an event, add its sections, draw the layout, publish it, and open their own drafts again. Admins still use the API.

## Consequences

- Large events become possible without sending tens of thousands of seats to every visitor.
- Phase 1 gets two more stories.
- Phase 2 compares its locking variants on events sold by seat. Its design also has to decide how Redis picks free seats in a section, because one key per chosen seat does not answer that.
- The web app of Phase 3 shows both ways of selling, and draws the map from the layout.
- A customer of an event sold by section can be refused although the section still has some seats, when they ask for more than are left. The answer does not say how many are left.
- Phase 3 becomes clearly larger. Its design decides how the editor works and in which order the stories are built, and also brings the endpoints to list and read your own drafts, which Phase 1 leaves out.
- In Phase 1, sections and seats cannot be changed once they exist, so a mistake means a new draft. That is hard to accept in an editor. The design of Phase 3 decides whether the sections of a draft can be changed. A draft has no orders, but the change must not overlap with publishing, and a layout names sections by their name.
- Until Phase 3, a layout is sent through the API.

## Alternatives considered

- **Only by seat**: one way to buy, but large events need a map of tens of thousands of seats.
- **Sections with a counter instead of seats**: faster, but a second mechanism against double selling, with its own proof, and tickets without a seat number.
- **Show how many seats are left**: more helpful, but the owner does not want to publish it, and it changes with every order.
- **Pick seats at random**: hides how far the sale has come, but splits groups.
- **A layout made from fixed shapes, or an SVG file**: fixed shapes do not fit every room, and an SVG file can carry scripts into the browser of every visitor.
- **An editor in a phase of its own after Phase 3**: keeps Phase 3 small, but events would have no real layout until then.
- **Venues with a layout that several events share**: saves typing, but needs more tables and stories. It can be added later without changing how seats are sold.
