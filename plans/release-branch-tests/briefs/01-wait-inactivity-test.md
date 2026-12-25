# Inactivity test of eight76 wait

Issue: PROJ-1397 · Report: `plans/release-branch-tests/reports/01-wait-inactivity-test.md`

## Objective

The test "does not trigger inactivity-timeout while a worker is actively producing output" in `cli/src/daemon/commands.test.ts` (line 1278) passes because the behaviour is right.

## Current state

It fails every time, also alone, with `expected 2 to be 1`: `commandWait` answers 2 for a worker that prints a line every 100 ms for 3 seconds and then exits 0. Exit code 2 means a usage error, a timeout or an inactivity timeout. The test expects 1 with `endReason: 'startup-failed'`.

## Requirements

- [ ] Find which path in `commandWait` (`cli/src/daemon/commands.ts`) answers 2, by printing the JSON line the test already collects. Write that line in the report.
- [ ] Decide from the code and the comments beside the test whether the product or the test is wrong, and repair that one. If a worker that is printing counts as silent, the product is wrong.
- [ ] Don't raise a timeout, skip the test or weaken an assertion to make it pass.

## Constraints

- You have a small token budget. Read only `commandWait`, the code it calls to read activity, and this test. Search with `rg -n` and read ranges, not whole files.
- Change nothing else. Don't commit, push or start other agents.
- Remove every debug print.

## Verification

In `cli`, run the test three times, then `npx vitest run --testTimeout=30000 src/daemon/commands.test.ts` once, and `npx tsc --noEmit`.

## Deliverables

The uncommitted change and a report of at most 25 lines: cause, repair, and the result of each command.
