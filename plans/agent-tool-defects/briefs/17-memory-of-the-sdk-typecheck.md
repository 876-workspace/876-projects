# Memory of the SDK typecheck

Issue: PROJ-1412. Report: `reports/17-memory-of-the-sdk-typecheck.md`

## Objective

The typecheck of the SDK does not run out of memory on a machine with 8 GB.

## Scope

- `sdk/package.json`: only the script `typecheck`
- the test file beside each of them

## Current code

- `"typecheck": "tsc --noEmit"`. Node's default limit on a machine with 8 GB is about 2 GB, and `tsc` of the SDK needs more: "JavaScript heap out of memory".
- Scripts must work in every shell, also on Windows, so `NODE_OPTIONS=... tsc` is not possible.

## Requirements

1. Run the same compiler with a limit of 4,096 MB: `node --max-old-space-size=4096 node_modules/typescript/bin/tsc --noEmit`. Check that this path exists in `sdk/`.
2. Change no other script and no `tsconfig`.

## Tests to write

- None. Run the script.

## Verification

`pnpm --filter @876/projects typecheck`. Give its result and its time. Read `guidance/worker-rules.md` of this plan first.
