# Events and reminders come through a provider and hide when not configured

## Context

My Work shows "No upcoming events" even when no calendar provider exists. Projects is open source and must run without 876 services. The calendar module serves events and reminders today.

## Decision

- Every My Work section returns one of `ok`, `empty`, `not_configured` or `unavailable`.
- `not_configured` and turned-off modules (Goals off, for example) hide the section entirely.
- `unavailable` shows an error and never a zero (as in insights Decision D05).
- The agenda reads through the calendar module's existing provider path. A standalone install with no provider returns `not_configured`.

## Consequences

"Goals are turned off for this organization." and empty "My teams' Issues" no longer appear on My Work.
