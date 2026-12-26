# Trial figures

## Objective

After a few days of Watch and On, figures show whether coordination helped, and what it cost in waiting.

## Scope

- `cli/src/daemon/costs.ts` (daily counters), `cli/src/heavy-stats.ts`
- `sdk/src/machines.ts` (`machineHeavyStatsSchema`)
- `cli/src/daemon/oom-log.ts`, new

## Requirements

### 1. Daily figures for each machine

| Figure | Source |
| --- | --- |
| Heavy commands, by the guard, by `eight76 heavy` and found by the scanner | Queue |
| Commands that waited, and the minutes in total, the median and the longest | Queue |
| Commands that started because the time was over | Queue |
| Watch: commands that would have waited, and for how long | Queue |
| Commands that ended at their own limit | `memory.events` |
| Processes that the kernel ended for the whole machine | Kernel log |
| The least free memory of the day | Samples |
| The mode of the day | Switch |

The kernel log: read `journalctl -k -o json` since the last read, at most once in 5 minutes. Count `CONSTRAINT_NONE` and `CONSTRAINT_MEMCG` apart. Without permission to read the log the figure is unknown and not 0.

### 2. Output

`eight76 heavy stats --days 7` prints a table with one row for each day, and `--json` the same values. The machine statistics on the Fleet page show the same figures, in the part that shows waiting minutes today.

### 3. Verdict line

`eight76 heavy stats` ends with one sentence from the figures, without a judgement: `Watch, 3 days: 214 heavy commands. 31 would have waited, 74 s in the median. The kernel ended 6 processes.`

## Constraints

- No command arguments in the figures: keys only, as `Costs` does today.
- Keep 90 days.

## Out of scope

Charts, and comparing machines.

## Verification

- A test of the reader of the kernel log with real lines of both kinds, from the research.
- A test that a day without a readable log is unknown.
- The tests of `costs` and `heavy-stats`, and the typecheck of `sdk` and `cli`.

## Deliverables

The code, a changeset, and `reports/11-trial-figures.md`.
