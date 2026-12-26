# Heavy commands started by memory

## Objective

A machine starts as many heavy commands as its memory holds. A command waits for a limited time, and then runs.

## Scope

Read D03 and D04 first.

- `cli/src/daemon/queue.ts` (`decideHeavyAdmission`, `EXCLUSIVE_HEAVY_CLASSES`, `leaseClass`, `update` near line 1160)
- `cli/src/guard/runner.ts`, `cli/src/guard/busy.ts`, `cli/src/guard/resolve.ts`
- `cli/src/heavy.ts` and its wait options
- `sdk/src/agent-daemon/protocol.ts`

## Requirements

### 1. Decision

```ts
export type MemoryDecision =
  | { admit: true; reason: 'fits' | 'waited' | 'too-large' }
  | { admit: false; reason: string; neededMb: number; freeMb: number }

export function decideByMemory(input: {
  expectedMb: number
  availableMb: number
  totalMb: number
  /** Heavy commands that run now, adopted ones too. */
  running: readonly { expectedMb: number; rssMb: number }[]
  cores: number
  waitedMs: number
  waitMs: number
  exclusive?: 'deploy' | 'migrate'
  runningOfExclusive: number
}): MemoryDecision
```

`free = available - sum(max(0, expected - rss)) - reserveMb(total)`. The function `reserveMb` is in Phase 2.

| Case | Machine | Available | Running (expected, now) | Expected | Waited | Result |
| --- | --- | --- | --- | --- | --- | --- |
| First check | 7,745 | 5,500 | None | 2,560 | 0 | Start, `fits` |
| Second at the same moment | 7,745 | 5,400 | (2,560, 100) | 2,560 | 0 | Wait. Free: 1,778 |
| The same, after the limit | 7,745 | 3,000 | (2,560, 2,400) | 2,560 | 180 s | Start, `waited` |
| Third on a large machine | 30,720 | 22,000 | (2,560, 300), (2,560, 300) | 2,560 | 0 | Start. Free: 13,384 |
| Larger than the machine | 7,745 | 6,000 | None | 9,000 | 0 | Start, `too-large` |
| Second deploy | 30,720 | 22,000 | One deploy | 3,072 | 0 | Wait, up to the limit |

- Remove the rule of one check or test at a time, with `EXCLUSIVE_HEAVY_CLASSES` for `check`, and `leaseClass`. `deploy` and `migrate` stay exclusive, also with a limited wait.
- Keep `heavyConcurrencyLimit(cores)` as an upper bound. It also only makes a command wait.
- With pressure (PSI `some avg10`) of 20 or more, a command waits even when memory seems free.
- After a command starts, the next one in the same pass sees it in `running` with `rss` 0.

### 2. Order

Keep `sortedPending`. A command that fits may pass one that does not, while the one passed has waited less than half of the limit. After that nothing passes it.

### 3. Waiting

- `waitMs` comes from `coordination.status`. `EIGHT76_GUARD_WAIT` and `--max-wait` still win for one command, and are cut at 15 minutes.
- When the time is over the queue answers `admitted` with `reason: 'waited'`. Remove `expired`, `formatHostBusyBlock`, the exit code 75 and what only they use, in the guard, in `heavy.ts` and in the protocol. Search for `75` and for `HOST_BUSY` in the SDK guidance text, and correct it.
- Text while it waits, on the standard error, at the start and each 60 seconds:
  `876: waiting for memory on hz-main: pnpm typecheck needs about 2.5 GB, 1.7 GB is free. 2 heavy commands run (tsc in 876-projects, 2.2 GB, by PROJ-1376). Starts by 13:33:34 at the latest.`
- Text when it starts after the limit: `876: starting now with a memory limit of 3.8 GB.`
- For `too-large`: `876: pnpm test needs about 9 GB and hz-main has 7.6 GB. It starts with a limit of 6.4 GB and will probably end. powerhouse has 18 GB free.` The machine comes from Phase 8; leave the last sentence out until then.

### 4. Modes

| Mode | Queue |
| --- | --- |
| `off` | The guard runs the command at once and does not call the queue |
| `watch` | The command is entered and starts at once. The queue records whether it would have waited, and how long |
| `on` | As above |

When the daemon cannot be reached, the command runs at once. Remove `waitViaLocalProcFallback`; the fallback queue of the guard is not needed any more.

## Constraints

- No command is ever refused, and no exit code is added by the guard.
- Sharing one result for the same verification (`dedupKey`) stays as it is.

## Out of scope

Worker slots and the launch queue.

## Verification

- `decideByMemory` with each row of the table.
- A test of the queue: three equal commands enter in one pass on a machine of 7,745 MB; one starts, two wait, and both start at the limit.
- A test that nothing passes a command after half of its time.
- A test that no path of the guard returns 75.
- The existing tests of `queue`, `guard`, `heavy`, and the typecheck of `sdk` and `cli`. Remove tests of removed behaviour and list them in the report.

## Deliverables

The code, a changeset, and `reports/03-starting-by-memory.md`.
