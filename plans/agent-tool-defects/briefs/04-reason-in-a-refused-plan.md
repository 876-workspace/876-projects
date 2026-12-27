# Reason in the refusal of a plan

Issue: PROJ-1458. Report: `reports/04-reason-in-a-refused-plan.md`

## Objective

A refused plan names the file, the rule and the text of the first problems.

## Scope

- `apps/api/src/modules/delivery/delivery.plan-import.ts`: only near line 950
- the test file beside each of them

## Current code

- When `checkPlanningFolderWriting` finds an error, the answer is `projects/plan-import-invalid` with the reason "Record text does not follow the engineering handbook." The findings are only in `details.violations`.
- `eight76 run finalize` prints the message alone, so nobody can repair the plan from it. `eight76 plans import` prints the details.
- Each finding has `path`, `message` and `severity`.

## Requirements

1. Make the reason from the findings with severity "error": "Record text does not follow the engineering handbook: <path>: <message>; <path>: <message>". Name at most three, then "and N more".
2. Keep `details.violations` as it is.
3. Shorten each message to 200 characters. Change no other refusal.

## Tests to write

- One error: the message holds its path and text.
- Five errors: three are named and it ends with "and 2 more".
- A warning alone does not refuse, as today.

## Verification

`pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.plan-import --maxWorkers=2`. Read `guidance/worker-rules.md` of this plan first.
