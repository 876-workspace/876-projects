# Stripe is a documentation profile

## Context

The Stripe style lives in guidance prose (`stripe-style-documentation`) and page shapes in `sdk/src/docs-page-shapes.ts`. Agents follow it unevenly.

## Decision

`stripe` is a profile in documentation settings and the default for 876 projects; `general` is the other built-in profile. A profile chooses page templates, required sections and reader layout. It shapes documentation only; it never asks a service to change its contracts to look like Stripe's.

## Consequences

Templates come from the profile through `docs.check`, so agents receive the template for the entity they document instead of reading a rule library.
