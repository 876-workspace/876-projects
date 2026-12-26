# Memory limit for each heavy command

## Objective

A heavy command that uses too much memory ends alone. Its session and its neighbours go on, and its agent reads why.

## Scope

Read D05 and the research first.

- `cli/src/daemon/heavy-scope.ts`, new
- `cli/src/guard/runner.ts` (`defaultSpawnTool`), `cli/src/heavy.ts` (`runHeavyCommand`, near line 407)
- `cli/src/daemon/queue.ts`, `cli/src/daemon/proc-scan.ts`, `cli/src/daemon/costs.ts`
- `sdk/src/agent-daemon/scope.ts`, `sdk/src/agent-daemon/protocol.ts`

## Requirements

### 1. Limit

```ts
/** 1.5 times the expected memory, at least 2 GB, at most the machine less its reserve. */
export function heavyLimitMb(input: { expectedMb: number; totalMb: number }): number
export function reserveMb(totalMb: number): number
```

`reserveMb` is 15% of the machine, from 1,024 to 4,096.

| Machine | Expected | Reserve | Limit |
| --- | --- | --- | --- |
| 7,745 MB | 2,560 | 1,162 | 3,840 |
| 7,745 MB | 6,000 | 1,162 | 6,583 |
| 30,720 MB | 2,560 | 4,096 | 3,840 |
| 30,720 MB | 900 | 4,096 | 2,048 |

### 2. Commands that come through the guard or `eight76 heavy`

- The answer to `heavy.started` gains `limitMb: number | null`. Null means no limit: the mode is `off`, or the machine has no systemd.
- With a limit, start the command with `scopedUnitCommand`, unit `876-heavy-<job id>`, and the properties `MemoryMax`, `MemorySwapMax=0`, `OOMPolicy=continue`. Keep the existing `oom_score_adj`. Output, input, working directory, environment, signals and exit code stay as they are today.
- In `watch`, start the command without a limit and record what the limit would have been.
- When `systemd-run` cannot start the scope, run the command without it, once, with one warning. Never fail a command for this.

### 3. Commands that went around the guard

`ProcScanner` already returns them as `busyTrees`. In the mode `on`, when a tree matches a signature or passes 1 GB:

```ts
export async function adoptTree(input: {
  id: string
  pids: readonly number[]
  limitMb: number
  support: ScopeSupport
  run?: (file: string, args: string[]) => Promise<void>
}): Promise<'adopted' | 'gone' | 'unsupported' | 'refused'>
```

- Call `StartTransientUnit` with `busctl`, as the research shows. Pass all processes of the tree in one call. Use `--user` where the scope support is `user`.
- Adopt a tree once. Read the start time of each process again right before the call, so that a reused process id is never moved.
- Never move: a process of an agent tool itself (the binaries in `HARNESS_LAUNCH_PROFILES`), the daemon, Rex, an SSH server, a database, or a process that already has a scope named `876-heavy-*`. For a tree whose root is one of them, move only the heavy child and what is below it.
- A tree with `next dev`, `vite` without `build`, or another development server is measured and never adopted.
- The scan runs every 2 seconds (`HEAVY_SAMPLE_MS`). A match by signature is adopted at the first scan, without waiting for 1 GB.

### 4. The end at the limit

- The command ended at its limit when its exit is 137, or a child was ended, and `memory.events` of the scope counts `oom_kill` above 0. Read the file before the scope is collected; for an adopted tree the daemon reads it with each sample.
- Report it with one line on the standard error of the command: `876: pnpm typecheck ended at its memory limit of 3.8 GB on hz-main. Run a smaller part, or give more with: eight76 heavy --memory 6000 -- pnpm typecheck`.
- For an adopted tree the daemon writes the same text to the activity of the session. Phase 7 turns it into a message.
- `Costs` records an ended command as "at least this much": the next expected memory is the limit times 1.5, not the peak. Add `endedAtLimit` to `CostRecord` and test it.

## Constraints

- No limit for an agent session or a worker. Do not touch `scopedWorkerCommand`.
- Do nothing in the mode `off`.
- Linux only. On other systems the functions return `unsupported`.

## Out of scope

The order in which commands start (Phase 3).

## Verification

- Tests of `heavyLimitMb` with the table above, of the never-move list, and of the reused process id.
- A test with a fake `run` that checks the exact `busctl` arguments for two processes.
- A test that a scope that cannot start still runs the command, with its exit code.
- `cli/src/guard`, `cli/src/daemon/queue*`, `cli/src/heavy*` and the typecheck of `cli`.
- A real scope is not possible in the cloud. The orchestrator tests it with the runbook.

## Deliverables

The code, a changeset, and `reports/02-memory-limit-of-a-command.md`.
