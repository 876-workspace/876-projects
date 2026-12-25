# Loading ring, saving buttons, pickers and form guards

Issue: PROJ-1302 · Plan: Console interface standard in Projects, Phase 14 · Report: `reports/14-shared-controls.md`

## Objective

Waiting, saving, picking and leaving a form behave as they do in Console.

## Requirements

Requires Phase 2. Do not edit list files that Phases 4 to 10 own; list what you skip.

1. **Loading ring.** Copy Shared UI `components/spinner.tsx` and its `animate-ring` rules from commit `74a58c8bc`. Replace spinning refresh icons and "Loading…" text in buttons and small regions. Skeletons stay for page and list loading. The AI usage ring is a different control; leave it.
2. **Saving buttons.** Add `loading` to `design-system/primitives/button.tsx` from Console. The button keeps its width and colour, ignores clicks, and tells screen readers it is busy. Use it for every submit and confirm button that changes its label or disables itself today. Double submission must be impossible.
3. **Record picker.** Copy Console `adaptive/pickers/entity-select.tsx`. Use it wherever a form picks a person, team, project, goal, cycle, release or customer from a list that can pass 50 entries. It searches the server.
4. **Collection sections.** Copy Console `adaptive/collection-section/`. Use it for sections with several small records: goal and project links, customer contacts, team members, resource pins, issue relations.
5. **Unsaved changes.** `use-unsaved-changes.tsx` is here but few forms use it. Add it to every create and edit form with more than one field, and to the document and comment editors where they do not already keep a draft.
6. **Errors.** Take Console's `app-error.tsx` changes: one notice for one failure, with Retry, a reference number, and no internal wording.
7. **Search in settings and pickers** uses the same input, with `/` and Escape.

## Out of scope

Form fields and layout, validation rules, the rich text editor.

## Verification

- Tests: a double click submits once; a failed save returns the button and keeps the input; leaving a changed form asks first, and leaving after a save does not
- `git grep -n "animate-spin" -- src` returns nothing outside the ring, or the report names each one left
- Screenshots of a button saving, the picker, a collection section and the leave question
