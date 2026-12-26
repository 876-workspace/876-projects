# When the stored shell appears

## Context

A signed-out visitor should not see the app's frame, and a faulty shell must be removable from devices.

## Decision

- The worker answers only addresses whose first part is in the app's own route list. Sign-in, callbacks, public forms, portals, APIs and unknown addresses are never answered.
- The signed-in frame sets `876:app-shell` in local storage. Sign-out and the sign-in page remove it. Without it, the shell shows only the themed background and hands over.
- `APP_SHELL=off` at build time produces a worker with no page handling that takes over at once.

## Rationale

The worker must decide at once and cannot read local storage, so it decides by address and the shell decides what to show. Local storage holds a flag, not a session.

## Alternatives considered

- Remove the worker at sign-out: works, but every sign-in would install it again.
- Installed apps only: the worker cannot tell in time, and browser tabs benefit too.

## Consequences

A person whose session ended elsewhere sees the frame outline briefly before sign-in. It holds nothing private.
