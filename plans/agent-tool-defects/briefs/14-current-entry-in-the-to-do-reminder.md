# Current entry in the to-do reminder

Issue: PROJ-1449. Report: `reports/14-current-entry-in-the-to-do-reminder.md`

## Objective

The to-do reminder names the entry that is current now, or none.

## Scope

- `cli/src/integration/hook-run.ts`: only `todoReminderText`
- `cli/src/integration/hook-todos.ts`
- the test file beside each of them

## Current code

- This also repairs PROJ-1494.
- `todoReminder` stores the title of the current entry as `todoList.current` when a hook sees a new list, and names it 15 minutes later. When two hooks run together, or an entry is renamed later, that title is old.
- `SessionState` also has `tasks`, the newest list the hooks know. `sentTodoList` reads it for TaskCreate and TaskUpdate.
- `todoReminderText` reads the newest state under the lock of the session, as `latest`.

## Requirements

1. Before the reminder text is made, take the current entry from `latest.tasks` when that list is not empty: the first one in progress, else the first pending one. Use it in place of the stored title.
2. When `latest.tasks` is not empty and every entry is done, send no reminder.
3. When `latest.tasks` is missing or empty, use the stored title as today.
4. Give the list to `todoReminder` as a new optional argument, so that it stays a pure function.

## Tests to write

- The stored title is "Old" and the tasks have "New" in progress: the text names "New".
- All tasks are done: no text.
- No tasks: the stored title, as today.
- Two updates at once, through `todoReminderText` or its caller: the reminder names the entry of the later list.

## Verification

`pnpm --dir cli exec vitest run src/integration/hook-todos src/integration/hook-run --maxWorkers=2`. Read `guidance/worker-rules.md` of this plan first.
