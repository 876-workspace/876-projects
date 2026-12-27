# Inactivity test of eight76 wait

Issue: PROJ-1188. Report: `reports/18-inactivity-test-on-a-fast-machine.md`

## Objective

The inactivity test of `eight76 wait` passes on every machine.

## Scope

- `cli/src/daemon/commands.test.ts`: only the test "does not trigger inactivity-timeout while a worker is actively producing output and honors --inactivity-timeout 0 and env var"
- the test file beside each of them

## Current code

- The test fails on powerhouse at the first `expect(activeCode).toBe(1)`: the answer is 2. On other machines it passes.
- 2 means that the wait ended by its own time limit or by inactivity. The worker writes 30 ticks in 3 seconds, `--timeout` is 8000 and `--inactivity-timeout` is 1500.
- Run it first: `pnpm --dir cli exec vitest run src/daemon/commands.test.ts -t "does not trigger inactivity-timeout" --maxWorkers=1`, and print `lines[0]` to see the reason.

## Requirements

1. Find out from the printed answer why the wait ends with 2. Write the cause in the report.
2. When the cause is only the time in the test, give it limits that hold on a slow machine too, or a clock the test controls.
3. When the cause is a defect of `commandWait` or of the daemon, do not change that code. Describe it in the report with file and line, and leave the test as it is.
4. The test must still fail when an active worker is called inactive.

## Tests to write

- None beside the changed one. Run it ten times in a row and give the result.

## Verification

`pnpm --dir cli exec vitest run src/daemon/commands.test.ts --maxWorkers=2`. Read `guidance/worker-rules.md` of this plan first.
