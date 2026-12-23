# Usage sheet layout

## Context

The Claude mobile sheet (`plans/ai-usage-widget/research/reference/`) shows one account: one header, a headline card, a session card and a weekly card. Projects must show about ten accounts.

## Decision

Use the overlay's own header with refresh and about in its capsule. Show the headline, then the most-used account in full, in the Claude layout. List every other account below as a row grouped by product, which opens in place. Accounts that could not be read stay in their group with the reason. Phones get the bottom sheet and wider screens the popover, with the same content.

## Rationale

The most-used account answers the usual question at a glance, and rows keep ten accounts scannable.

## Alternatives considered

- Every account in full: about twenty meters to scroll through, as today.
- Provider filter chips: grouping does the same without a control.

## Consequences

The provider chips and the body's own header are removed. The Home widget uses the same body without a header.
