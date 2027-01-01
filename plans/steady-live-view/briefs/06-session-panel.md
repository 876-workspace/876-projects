# Session panel

## Objective

A click on a card or worker opens its session beside the list, where it can be seen.

## Scope

- `src/features/agents/agents-page.tsx` and the details it draws: `fleet/agent-trail.tsx`, `agent-crew.tsx`, `session-timeline.tsx`
- The list and detail layout in `src/design-system/layout/list-detail-shell.tsx`, and the sheets in `src/design-system/adaptive/overlay`

## Current code

The selected session is drawn in a card after the last one, so a click seems to do nothing. Home links to `/agents?session=<id>`.

## Target design

1. From 1024 pixels the session opens in a panel on the right, and the list stays in view and can be scrolled by itself. Below that it opens as a full-height sheet.
2. The address holds `?session=`. Back closes the panel. Opening another one replaces it. Escape and a close button close it, and the focus returns to what opened it.
3. The panel shows, in this order: name, Issue and Goal, status sentence, to-do list, workers, handovers, timeline, report. It reads on opening and then every 30 seconds while the session runs.
4. A session that is gone or not visible says so, with a way back.

## Tests to write

- Opening from the address, replacing, Back, and the return of the focus.
- A session that cannot be read shows its message, not an empty panel.

## Checks

The typecheck of each changed package, ESLint on the changed files, and the tests named here. Write real numbers in the report, also of failures.
