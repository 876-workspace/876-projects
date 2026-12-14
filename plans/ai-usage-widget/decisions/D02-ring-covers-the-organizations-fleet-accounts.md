# The ring covers the organization's fleet accounts

Status: accepted (proposed; owner 2026-12-14)

## Context

`fleetAccountSchema` (`sdk/src/machines.ts`) has no owner user, so Projects cannot tell which accounts belong to the viewer.

## Decision

The ring and sheet cover every fleet account in the organization, and only for viewers allowed to see the fleet (`delivery.view` with the agents feature, as `src/app/api/delivery/fleet/route.ts` requires). Viewers without that access see no ring. A per-person filter waits until accounts gain an owner.

## Consequences

Solo owners and small teams see exactly their accounts. Larger organizations will want "my accounts"; file an Issue for account ownership when one asks.
