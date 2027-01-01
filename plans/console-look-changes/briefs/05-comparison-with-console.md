# Comparison with Console

## Objective

What is still different from Console is known, and is either repaired or written down with a reason.

## Scope

The whole `src/design-system` and `src/components/shell`, compared with the source commit. Repairs only in styles and generic components.

## Current code

The phases 1 to 4 take the changes that were known on 2027-01-01.

## Target design

1. Compare each copied file with its source and list the differences: wanted in Projects, missed, or unclear.
2. Compare by eye, side by side: a list, a record, a form, settings, an empty list, an error, a loading page, in light and dark, at 390 and 1440 pixels.
3. Repair what was missed and is small. Write the rest in `reports/05-comparison-with-console.md`, with the page, the difference and a proposal. The owner decides on those.
4. Update `SOURCE.md`.

## Tests to write

None, unless a repair needs one.

## Checks

Typecheck, ESLint on the changed files, and the tests of the changed folders. Pictures as the plan's Verification says. Write real results in the report.
