# Goal of another project in the answer

Issue: PROJ-1477. Report: `reports/03-goal-of-another-project.md`

## Objective

Adding an Issue to a Goal of another project says so, and not that the Goal does not exist.

## Scope

- `apps/api/src/modules/issues/issues.service.ts`
- `apps/api/src/http/errors.ts`
- the test file beside each of them

## Current code

- Near lines 863 and 1663: `if (body.goalId && (!goal || goal.projectId !== targetProject?.id)) return getError("projects/goal-not-found")`. The two cases share one answer.
- `goal` comes from `workStructure.resolveGoalById(tenant.id, id)`, so it belongs to the same tenant.

## Requirements

1. Add the error `projects/goal-in-another-project`, status 422, text: "This Goal belongs to another project. Choose a Goal of the Issue's own project, or leave it out." Put it beside `projects/goal-not-found`.
2. Return it in both places when the Goal exists and its project is another one. A Goal that does not exist stays `projects/goal-not-found`.
3. Do not change the check inside the transaction (`lockLiveGoal`) or other modules.
4. If a list of all error codes or an API description has a test, add the code there.

## Tests to write

- Create with a Goal of another project: the new code.
- Update with one: the new code, and the Issue is unchanged.
- Create with an unknown Goal: `projects/goal-not-found`.

## Verification

`pnpm --filter @876/projects-api exec vitest run src/modules/issues src/http --maxWorkers=2`. Read `guidance/worker-rules.md` of this plan first.
