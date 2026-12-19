# Tests and typecheck errors failing on main

Issue: PROJ-1013
Repository: 876-workspace/876-projects, branch `fix/tests-failing-on-main` from `origin/main`. Do not commit.

## Objective

Make these pass on main without weakening what they check:

1. `cli/src/daemon/usage-snapshot.test.ts` > "reports each window fresh under two collection intervals and stale after".
2. `cli/src/daemon/queue.ts(153,10)`: TS2394, overload signature not compatible with its implementation.
3. `sdk/src/client.test.ts` > "createProjectsClient exposes all resource namespaces".
4. `mcp` typecheck: Zod `ZodObject ... is not assignable to parameter of type 'SomeType'` errors (for example `mcp/src/code-tools.ts:41,97`, `mcp/src/coordination-tools.ts:161`). Find the cause first: two Zod versions or a wrong import path are likely; fix it at the source (one Zod version, or the correct import), not with casts.

For each, find whether the test expectation is stale or the code regressed, and fix the right side. Say which in the report.

## Checks

From each package: run only the named test files, then `npx tsc --noEmit -p .` in cli, sdk and mcp. All must be clean.

## Report

`plans/rex-execution-runtime/reports/15-tests-failing-on-main.md` in your worktree: cause and fix per item, command output.
