# To-do lists that stay current

## Objective

The live view shows the step an orchestrator is on, also after hours of work.

## Scope

- `cli/src/integration`: `hook-run.ts`, `hook-normalize.ts`, `hook-todos.ts` and the files of `~/.876/sessions`
- `sdk/src/agent-session-state.ts`

## Current code

- An orchestrator had eight items with six done, and the live view kept showing 1 of 5 for hours. A `projects_session` update put it right. The agent was reminded six times that its list was old.
- The chat id of the folder in which Claude Code keeps its tasks differed from the id of the session file. Not confirmed as the cause.
- The cards now show the current step in place of the last tool call, so an old list is a wrong card.

## Target design

1. Find the cause with a test that replays the hook events of a long session: tasks created, updated and added, a compaction, a new working folder, sub-agents.
2. Every change of the list reaches the server within one minute. A failed send is tried again with the newest list, never an older one.
3. A sub-agent never replaces the list of its parent.
4. The server stores the time of the last list. The card shows a step older than 30 minutes, while the agent works, without the moving light.

## Tests to write

- The replay of item 1, with the list after each event.
- Two sends out of order leave the newest list.

## Checks

The typecheck of each changed package, ESLint on the changed files, and the tests named here. Write real numbers in the report, also of failures.
