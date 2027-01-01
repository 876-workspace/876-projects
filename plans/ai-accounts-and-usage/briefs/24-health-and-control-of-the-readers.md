# Health and control of the readers

## Objective

Readers cost little, problems are seen before people ask, and one reader can be stopped everywhere within minutes.

## Scope

- `cli/src/daemon/ai-readers/run.ts` and the collection loop, `usage-reader-state.ts`
- The heartbeat's answer; a small table of stopped readers; Fleet → Machines

Read D01, D02, D08 and D12. Phase 5 comes first.

## Requirements

### 1. Interval by use

| Account | Read |
| --- | --- |
| Used by a running agent on any machine | Every 5 minutes, as today |
| Not used, in the ring | Every 30 minutes |
| Not used, in the list or hidden | Every 2 hours |
| Any, when a reset passes | Once, within a minute |
| The person opens the sheet or presses refresh | Once, if the last read is older than a minute |
| A usage command, `fleet status` or the check before a launch | Always, as Phase 7 says |
| Money | Every 30 minutes; spend every hour |
| Unofficial source | Never more often than every 15 minutes |

- `USAGE_FRESH_SECONDS` becomes three times the interval of that account, sent with the reading, so that an idle account does not look old. Find every use of the constant.
- Spread the reads of one machine, at most two at a time. Today reading Claude takes 5 to 11 seconds of work per folder.
- Measure the processor time of the daemon and the programs it starts, for one hour with five idle and one busy account, before and after. Put both in the report. The daemon was seen at 86% of a core after 16 hours (PROJ-1746): look for the cause in the collection loop, and say if it is somewhere else.

### 2. Health

For each reader and machine: last good read, last try, failures in a row, reason, next try, time it took, and the version of the tool. It travels with the heartbeat only when it changed. Fleet → Machines shows it in one table, with the installed version of `eight76`. Keep the share of good reads per day for 90 days.

When the same reader fails with `unexpected-answer` on three accounts or for a day, the provider changed its answer: administrators get one notice, "GLM usage cannot be read since 14:00. Its answer changed." Nothing of the answer is in it.

### 3. Stop

- A service administrator stops a reader by its key, with a reason and an optional end. An organization administrator can do it for the own organization.
- Each heartbeat's answer names the stopped readers when the list changed. A daemon obeys before its next read and keeps the last list when it has no connection.
- The accounts say "Reading paused: <reason>", with the last value and its age. Nothing else changes.
- It is checked at one place, in `run.ts`, before a reader starts.

## Out of scope

Changing readers from the server.

## Verification

- The table of intervals with a false clock; a reset; two machines with one account read it once.
- A stop that arrives, ends, and is kept without a connection.
- The freshness of an account read every 2 hours.
- Typecheck of every package.

## Deliverables

The code, the migration, the tests, a changeset, and `reports/24-health-and-control-of-the-readers.md`.
