# Unmatched Goal key in a plan import

Issue: PROJ-1384 · Report: `plans/plan-import-goal-key/reports/01-unmatched-goal-key.md`

## Objective

A plan import never creates a Goal whose name is a key.

## Current code

- `sdk/src/planning-folder.ts`, `planImportGoal`: `--goal` or the manifest's `goal` becomes `{ key: GOAL_KEY_RE.test(input) ? input : null, name: input }`, so a key is also stored as the name.
- `apps/api/src/modules/delivery/delivery.plan-import.ts`, after "Resolve links before validation": Goals are matched by ID, key, then name. With no match, `newGoalName = (goalSpec.name ?? goalSpec.key)!.trim().slice(0, 100)`, and step 5 creates that Goal.
- `cli/src/plans.ts`, about line 505: passes `goalCandidate?.name ?? goalCandidate?.key` to the writing check, which accepts a key.

## Requirements

| Value given | A Goal matches | Result |
| --- | --- | --- |
| ID, key or name | Yes | That Goal is used, as today |
| Key only, or a name that has a key's form (`GOAL_KEY_RE`) | No | `projects/goal-not-found`. Nothing is written |
| Goal ID (`ms_…`) | No | `projects/goal-not-found`. Nothing is written |
| Plain-language name, with or without a key | No | The Goal is created with that name, as today |

- [ ] The check runs in the API before the first write of any kind, and the dry run gives the same error.
- [ ] The rule lives once, beside `planImportGoal` in the SDK. Don't copy the pattern.
- [ ] The error says which value was not found, names up to three of the Project's closest Goals as key and name, and says how to create one: pass a plain-language name. Use the error's existing details field; add no new error code. Name only Goals of this Project.
- [ ] `eight76 plans import` prints that message and exits 1. The plan import in the MCP server returns it too.
- [ ] A folder whose manifest has a `goal` key and a `goalId` still imports when the Goal was renamed or its key changed: match `goalId` as well if the parser has it. If it does not, say so in the report and leave it.

## Tests

See each fail first.

- API: one case for each row of the table, plus the dry run. In the refused cases, assert that no Goal, Issue, Plan or Run is created.
- An existing case near line 3024 of `delivery.plan-import.test.ts` passes `goal: 'override-goal'`. If it expects a new Goal, give it a plain-language name; keep what it checks.
- Command line: the refused import prints the value and the closest Goals, and exits 1.

## Constraints

- Follow `AGENTS.md`. Change nothing else.
- Port 5432 on this machine is a live database. Never connect to it, and don't run an import against the live API.
- Don't commit, push, switch branches or start other agents.

## Verification

- The test files you changed, and `sdk` tests for `planning-folder`
- Type checks of `sdk`, `cli` and `apps/api` (`NODE_OPTIONS=--max-old-space-size=8192` for the API). Run independent checks at the same time.

## Deliverables

The uncommitted change and the report: cause, fix, changed files and a row per check with the result you saw.
