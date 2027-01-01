# The sidebar without a card

## Context

The sidebar of Projects is a glass card with an 8 px gap to the window, round corners and a shadow. The owner asked on 2027-01-01 that it no longer floats. Console dropped the card on 27 December.

## Decision

The sidebar fills the height of the window at its left edge, without gap, round corners or shadow. A hairline parts it from the page. Icons keep their colours. The personal themes of people still colour it.

## Rationale

One look in both apps, and more room for the page.

## Consequences

The loading frame, the resize handle and the collapsed width change with it.
