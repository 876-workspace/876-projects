# Loading ring, saving buttons, pickers and form guards

Issue: PROJ-1302 · Phase 14

## Summary

All seven requirements are in the worktree, uncommitted. What the Brief does
not reach, or Phases 4 to 10 own, is listed under Known limitations. Nothing was
checked on a signed-in page.

## Changes

1. **Loading ring.** Shared UI `spinner.tsx` and `animate-ring` copied. It
   replaces spinning icons and loading text in buttons and small regions.
2. **Saving buttons.** `Button` takes `loading`. `ActionButton` covers several
   buttons sharing one busy flag, `PostSubmitButton` browser-posted forms, and
   `ActionSubmitButton` server actions.
3. **Record picker.** `EntitySelect` copied; `RecordSelect` searches the server
   for people, teams, projects, goals, cycles, releases and customers,
   including the assignee and "Introduced in" controls on an issue.
4. **Collection sections.** Team members, resource pins, issue relations and
   initiative project links.
5. **Unsaved changes.** Create and edit forms, dialogs, settings editors and
   comment boxes. Editors that post a hidden value (layouts, statuses,
   blueprints) now report button edits too (`useAnnounceEdit`).
6. **Errors.** One notice with a reference number and fixed copy for internal
   messages.
7. **Search.** The settings search uses the shared input; `/` focuses and
   Escape clears.

## Changed files

About 340 paths (`git status`): mostly `src/features/`, `src/app/(app)/` and
`src/design-system/`. `.changeset/record-picker-options.md`.

## Verification

| Command                                                                  | Result                                                                                                                                          |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `npx tsc --noEmit`                                                       | Passed                                                                                                                                          |
| `pnpm --filter @876/projects typecheck`                                  | Passed                                                                                                                                          |
| `pnpm --filter @876/projects-api typecheck`                              | Passed with a 12 GB heap; ran out of memory at 4 GB                                                                                             |
| `npx vitest run`                                                         | 4766 of 4768 passed. The 2 failures were 5 s timeouts under load (`richdoc/field`, `docs-bulk-actions`); both files then passed alone, 19 of 19 |
| `pnpm --filter @876/projects-api exec vitest run src/modules/list-views` | 10 passed, 83 skipped                                                                                                                           |
| ESLint on changed files                                                  | 32 errors, 9 warnings; none new against `HEAD`                                                                                                  |
| `git grep --untracked -n "animate-spin" -- src`                          | Nothing                                                                                                                                         |
| Prettier on changed files, `git diff --check`                            | Passed                                                                                                                                          |
| Signed-in pages                                                          | Not run: no sign-in here                                                                                                                        |

Behaviour tests: `edit-template-form.guard.test.tsx` (double click submits once,
a failed save returns the button and keeps the input, leaving asks first and not
after a save) and `action-button.test.tsx`.

Screenshots are in `14-screens/` (saving, picker, collection section, leave
question; desktop and phone, light and dark). They come from a temporary
fixture page, since removed, not from product screens.

## Deviations

- The record option search in the API, SDK and web route gained `team` and a
  `projectId` filter. The filter only narrows what the caller may read.
- `issue-comments-data.test.tsx` could match the text in the comment box before
  it cleared. It now waits for the box to empty.

## Known limitations

Skipped because Phases 4 to 10 own the files:

- `design-system/views/*`: "Saving…", "Deleting…", "Searching…" and "Loading…"
  text, and no leave guard in the save view dialog.
- `design-system/data/view-heading.tsx`: pin and default toggles.
- `settings/users/_components/users-list.tsx`: Resend has no ring.
- `guidance/components/shared-rules-table.tsx`: "Promoting…".
- Customer contacts and customer or engagement project links are still tables,
  not collection sections.

Other:

- Server-action forms with plain buttons that never disabled or changed label
  (mostly customers and delivery library) can still be submitted twice.
- Issue row and bulk menus still list people and projects in the menu; they are
  not form pickers.
- The goal page has no goal link section.
- With several changed sections on one page, browser Back asks once for each.
- Components nothing imports were not converted: `components/work/*`,
  `sidebar-user-menu`, `member-picker`, `work-profile`,
  `features/layouts/layout-editor`, `features/custom-modules/status-editor`,
  `features/collaboration/client-grant-list` and
  `features/platform/integration-client-list`.

## Follow-up actions

- Try a save, a picker search and a leave question on a signed-in preview.
- Decide whether the skipped files and the plain server-action buttons get their
  own work.
