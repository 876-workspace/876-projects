# Back closes the top overlay first

## Context
No Console overlay adds a history entry; Android back and the browser back gesture leave the page with a sheet open.

## Decision
Opening an `Overlay` pushes a history entry (`history.pushState({ __overlay: id }, '')`); `popstate` closes the top overlay; closing it in the UI calls `history.back()` only when its own entry is on top. One overlay deep at a time. Reload never reopens an overlay.

## Rationale
Standalone Android users rely on back; browser users expect it.

## Alternatives considered
A search parameter per overlay (`?o=filters`): pollutes URLs and collides with view and layout parameters.

## Consequences
Phase 2 proves it against Next's router in Chromium and WebKit Playwright runs before migrating overlays.
