# Durations in hours in Issue filters

Issue: PROJ-1478. Report: `reports/05-durations-in-hours.md`

## Objective

`createdSince: -PT2H` gives the Issues of the last two hours.

## Scope

- `sdk/src/issue-list-filters.ts`
- the test file beside each of them

## Current code

- `dateValue` accepts `/^-P(\d+)([DW])$/`, Unix seconds and an ISO date. Everything else is refused with "Expected Unix seconds, an ISO date or a duration such as -P7D."

## Requirements

1. Accept also `-PT<n>H` and `-PT<n>M`, for hours and minutes. Nothing longer, such as `-P1DT2H`.
2. The refusal says "... or a duration such as -P7D or -PT2H."
3. Add -PT2H to the four descriptions that name -P7D.

## Tests to write

- -PT2H is now minus 7,200 seconds and -PT30M minus 1,800, with a fixed `now`.
- -P1DT2H and -PT are refused.

## Verification

`pnpm --filter @876/projects exec vitest run src/issue-list-filters --maxWorkers=2`. Then `pnpm --filter @876/projects-mcp exec vitest run src/gateway/describe src/gateway/read --maxWorkers=2`, because the descriptions are shown there. When a fixture of the tool list differs only by these texts, correct it. Read `guidance/worker-rules.md` of this plan first.
