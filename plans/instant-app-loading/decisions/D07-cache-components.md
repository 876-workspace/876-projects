# Cache Components in this delivery

## Context

Next.js Cache Components can send a prepared shell for each route and load it ahead. They change how every route renders, and they are off in all three apps.

## Decision

Cache Components stay off. No phase changes `cacheComponents` or `partialPrefetching`. They are looked at again after the measurements from this delivery.

## Rationale

The stored shell and the skeleton list give an immediate response without them. Turning them on would touch every page that reads cookies, and how OpenNext serves prepared shells on Workers is untested here.

## Alternatives considered

- Turn them on in Projects first: possible later, but it would mix two large changes and hide which one helped.

## Consequences

Layouts and pages follow the Suspense patterns in this plan, which are also what Cache Components would need.
