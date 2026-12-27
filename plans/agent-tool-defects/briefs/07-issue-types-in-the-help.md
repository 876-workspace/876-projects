# Issue types in the help for creating an Issue

Issue: PROJ-1476. Report: `reports/07-issue-types-in-the-help.md`

## Objective

`projects_describe` for `issue.create` shows headings only for types that exist.

## Scope

- `mcp/src/gateway/describe.ts`
- the test file beside each of them

## Current code

- Near line 275 the answer lists every row of `RECORD_HEADINGS` that starts with `issue`. The table in `sdk/src/work-lints.ts` also has `issue:enhancement`, `issue:refactor`, `issue:research`, `issue:documentation` and `issue:testing`.
- The types that exist by default are feature, task, subtask and bug. An organization can add its own, so `enhancement` may exist somewhere.
- The table is used by the checks too. Do not change it.

## Requirements

1. For `issue.create` and `issue.update` show the rows `issue`, `issue:bug` and `issue:feature`.
2. Add one sentence to the answer: "Other kinds of work use the type task with a workKind." Put it beside the headings, in a field named `note`.
3. Other resources are unchanged.

## Tests to write

- The answer for `issue.create` has no `issue:enhancement` and has the note.
- The answer for `goal.create` is unchanged.

## Verification

`pnpm --filter @876/projects-mcp exec vitest run src/gateway/describe --maxWorkers=2`. Read `guidance/worker-rules.md` of this plan first.
