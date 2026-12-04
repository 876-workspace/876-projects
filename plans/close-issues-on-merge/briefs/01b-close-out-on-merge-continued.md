# Close-out on merge, continued

Issue: PROJ-323
Repository: /root/wt/close-on-merge (branch fix/close-issues-on-merge). Edit only there. Do not commit.
Read `plans/close-issues-on-merge/briefs/01-close-out-on-merge.md` (the assignment) and D01 first.
Write your report to `plans/close-issues-on-merge/reports/01-close-out-on-merge.md`.

## State

The first worker stopped on quota without a report. Its uncommitted changes are in the working tree:
`cli/src/run-finalize.ts`, `cli/src/run-finalize-merge.ts` (new), `cli/src/cli.ts`,
`apps/api/src/modules/delivery/delivery.run-finalize.ts`, `delivery.run-closeout.ts` and
`delivery.run-closeout.repository.ts` (new), `delivery.execution-sweep.ts` (`endRunExecutions`),
`sdk/src/types.ts` (merge evidence on `runFinalizeInputSchema`), `sdk/src/guidance/seed.ts`,
`.agents/rules/projects/delivery-lifecycle.md`, both wrappers in `scripts/agent-tools/`, and tests.
The wrapper node lookup (Requirement 9) is done. Keep the existing work; do not start over.

## Objective

Finish Brief 01: check each of its nine Requirements against the code, complete what is missing, and make
the checks pass.

## Verification

Run, and record each command and result in the report:

- `pnpm --dir cli exec vitest run src/run-finalize` 
- the API tests for `delivery.run-finalize`, `delivery.status-cascade` and any new close-out test
- `pnpm --dir sdk exec vitest run src/guidance`
- `pnpm --dir cli typecheck`, `pnpm --dir sdk typecheck`, API typecheck. hz-main is short of memory: run
  each through `eight76 heavy --class check --memory 4g -- <command>` with
  `NODE_OPTIONS=--max-old-space-size=4096`, one at a time, and judge by exit code.

## Deliverables

The completed code and tests, and the report: each Requirement of Brief 01 with done or not done, changed
files, and every check with its result.

## Environment

- node is not on PATH in some shells. Prefix commands with
  `export PATH=/root/.local/share/fnm/node-versions/v22.23.2/installation/bin:$PATH;`.
- If the 876-projects MCP tools are unavailable, skip steps that need them and say so in the report.
- Judge each typecheck by its own exit code; never read `$?` after piping into `tail`.
