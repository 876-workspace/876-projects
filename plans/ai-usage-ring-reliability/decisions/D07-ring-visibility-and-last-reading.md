# Ring visibility and the last reading

## Context

Loading, failure, no access and no accounts all look the same today: no ring.

## Decision

The ring takes its place in the header as soon as the shell allows it. It is hidden only when the setting is off, the server answers 403, or a successful answer has no accounts. The last summary is kept in `localStorage` per organization and user for up to 24 hours and shown muted until a new one arrives. A percentage is removed once its limit has reset. Signing out clears it. Failures retry after 2, 5, 10 and 20 s, then every minute.

## Rationale

`localStorage` survives closing the installed phone app; session storage does not, and opening the app is when the ring is missed most.

## Alternatives considered

- A shared `UsageProvider`: only one header ring is mounted at a time, so it would share nothing.
- Live events: a one-minute refresh is enough for limits that move this slowly.
- Fetch on the server during page render: it would delay every page.

## Consequences

Account labels, plan names and percentages are stored on the device for up to a day. No token or full email address is in the summary.
