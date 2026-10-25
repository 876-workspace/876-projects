# UI Design and Copy

**Read when:** writing UI copy, buttons, or component styling.

**Skip when:** the task does not involve UI copy, buttons, or component styling.

Read this before writing UI copy or styling components in any app or shared UI
package, including consumer surfaces. Sidebar/workspace page structure lives
in `app-layout.md`; theme behavior lives in `app-theming.md`.

## UI Copy

**No wordy subheading/description paragraphs under section headers.** Do not add an explanatory `<p>` under a page or section `<h2>`/`<h1>` restating what the table/list below it already shows (e.g. "The subscribable plan catalog for X. Orgs provisioned onto this app default to..."). A bare heading is enough — the UI is not a place for prose. This also applies to `Empty`/`EmptyDescription` states: keep them to a short title, skip the descriptive sentence unless it conveys a non-obvious next step. Inline form-field hints (one short line under an input) are fine; restating the obvious is not.

## Buttons and status colors

**No green buttons.** Never style an interactive button (primary, `brand`, or any custom variant) green. Green is reserved for status indicators only (badges like "active"/"enabled"). If a button needs a strong accent, use the existing `brand`/`info` button variants — do not introduce a green button variant or inline green classes on a `<Button>`.
