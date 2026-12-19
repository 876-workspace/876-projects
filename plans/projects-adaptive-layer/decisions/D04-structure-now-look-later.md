# Structure is ported now and the Projects look is kept

## Context

The owner wants a UI overhaul of Projects that looks the same as Console. Console's layer separates structure from look: components hold structure and behaviour, `theme/adaptive.css` holds recipes, and every visual value is a token (Console D09).

## Decision

This plan ports structure and behaviour. `adaptive.css` is copied as-is, but where it reads a token that Projects names differently or lacks, Phase 1 adds the token to Projects' `tokens.css` with Projects' current value. Existing Projects token values are not changed. The visual redesign is separate work that edits tokens and recipes in Console and syncs them (D03).

## Rationale

Changing structure and look in one pass makes every diff hard to review and every regression hard to place.

## Alternatives considered

Adopt Console's token values now. Rejected: it is the redesign itself, and the owner wants that designed for both apps together.

## Consequences

After this plan, Projects screens have Console's layout and behaviour in Projects' colours. Screenshots in reports are compared for layout, not colour.
