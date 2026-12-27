# Name of a new orchestrator

Issue: PROJ-1468. Report: `reports/12-name-of-a-new-orchestrator.md`

## Objective

An orchestrator without an Issue has one steady name, and not the to-do it works on.

## Scope

- `sdk/src/agent-work-name.ts`: only the list for `input.isRoot`
- the test file beside each of them

## Current code

- For a root session `workNameCandidates` falls back to `currentTask`, `pendingTask` and `doneTask`, after the session, Run, Issue and assigned Issue. To-do lists sync all the time, so the name changes with each to-do.
- The list always ends with `UNTITLED_WORK`, "Untitled work".

## Requirements

1. Remove the three to-do candidates from the list for root sessions.
2. A root session without any title is named "New orchestrator" when its role is "orchestrator". Otherwise it stays "Untitled work".
3. Workers keep their list as it is.
4. Correct the comment above the function.

## Tests to write

- Root, role orchestrator, only a current to-do: "New orchestrator".
- Root with an Issue title: the title.
- Worker with only a current to-do: the to-do, as today.

## Verification

`pnpm --filter @876/projects exec vitest run src/agent-work-name --maxWorkers=2`. Then search for tests that expect a to-do as the name of a root session: `grep -rln "resolveWorkName\|workNameCandidates" src sdk/src apps/api/src`. Run those files, and correct an expectation only when this change explains it. Read `guidance/worker-rules.md` of this plan first.
