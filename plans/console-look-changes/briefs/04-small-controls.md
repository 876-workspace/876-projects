# Small controls

## Objective

Date fields, segments and the phone menus behave as Console repaired them.

## Scope

The date and time fields in `src/design-system/forms`, `.ds-segmented` in `theme/components.css`, and the account menu of the phone shell.

## Current code

These were copied before Console repaired them. It is not confirmed that Projects has each fault.

## Target design

For each: show the fault first, then repair it. If it is not there, say so and change nothing.

1. A date that is typed in part stays visible when the field loses the focus, with a message, and is not replaced by the old value or cleared.
2. The chosen segment stands out in dark: its fill and text have a contrast of at least 3 to 1 against the track.
3. The account menu inside More on a phone takes taps. The focus returns to More when it closes.
4. Nested rounded elements use the radius of the outer one less the gap between them.

## Tests to write

- A part of a date survives a blur. The menu inside the sheet can be used by tap.

## Checks

Typecheck, ESLint on the changed files, and the tests of the changed folders. Pictures as the plan's Verification says. Write real results in the report.
