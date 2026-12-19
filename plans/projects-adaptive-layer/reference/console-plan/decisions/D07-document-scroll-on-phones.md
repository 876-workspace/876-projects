# Phones scroll the document

## Context
`AppShell` is `h-svh overflow-hidden` and `<main data-console-main>` scrolls. In a phone browser the address bar cannot collapse, and the page loses up to 80px.

## Decision
At `compact`, the shell lets the document scroll: no fixed-height frame, `<main>` grows with content, chrome is `position: fixed` with reserved padding from layout tokens. Desktop (`medium`, `expanded`) keeps the current frame with inner scroll. Bottom sheets and docked panels scroll inside themselves with `overscroll-behavior: contain`. In `standalone` mode the document gets `overscroll-behavior-y: none`.

## Rationale
Most users use the browser, not an installed app.

## Alternatives considered
Inner scroll everywhere (the Claude app's model): right only for installed apps.

## Consequences
`PhoneTitleBar` observes against the viewport, not `main`. Anything that measures `[data-console-main]` scroll must be found and changed (Phase 4).
