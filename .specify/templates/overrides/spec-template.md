# Feature Specification: US-NN [FEATURE NAME]

**Task**: TASK-NNN, on the branch `feature/NNN`

**Created**: [DATE]

**Status**: Draft

**Phase design**: [link to docs/design/phase-N.md, and what this story takes from it]

**Input**: User description: "$ARGUMENTS"

## User Scenarios & Testing _(mandatory)_

<!--
  A spec holds exactly ONE story (ADR 0006): one kind of user, one result, and
  CI is green when it is merged alone. Technical work is written from the
  operator's or developer's side.
  If the title needs an "and", or there are more than about 7 acceptance
  scenarios, write a second task instead of a second story.

  Codes: TASK-015 → story US-15 → AC-15.1, AC-15.2, … Existing codes are
  never renumbered.
-->

### User Story 1 - [Brief Title]

As a [kind of user], I want [what] so that [why].

**Independent Test**: [How this can be tested on its own, and what it proves]

**Acceptance Scenarios**:

1. **AC-NN.1** **Given** [initial state], **When** [action], **Then** [expected outcome]
2. **AC-NN.2** **Given** [initial state], **When** [action], **Then** [expected outcome]

### Edge Cases

- What happens when [boundary condition]?
- How does the system handle [error scenario]?

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: The system MUST [specific capability] (AC-NN.1)
- **FR-002**: The system MUST [behaviour] [NEEDS CLARIFICATION: what is not decided yet]

### Key Entities _(include if the feature involves data)_

- **[Entity]**: [What it represents, its key attributes and relationships, without implementation]

## Success Criteria _(mandatory)_

<!-- Measurable, and free of technology. -->

- **SC-001**: [Measurable outcome]

## Out of Scope

- [What a reader could expect here, and which feature covers it, if known]

## Assumptions

- [A default chosen because the description did not say]
