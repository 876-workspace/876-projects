# Remove the memory holds from launch and heavy admission

Issue: PROJ-336 · Plan: Remove the memory holds from launches and checks, Phase 1 · Worker: Codex `gpt-6.2-sol` medium

## Objective

No worker launch and no `eight76 heavy` job waits for memory. Delete the memory-based holds, their hold reasons and their text. Pre-launch: delete outright, no flag, no compatibility.

## Where you work

`cli/src/daemon/**`, `cli/src/heavy.ts`, `cli/src/cli.ts`, `sdk/src/execution-requests.ts`, `sdk/src/fleet-digest*`, `apps/api/src/modules/execution-requests/**`, `GLOSSARY.md`, and the tests for each. Worktree `/root/wt/remove-memory-holds`.

## Facts you need (read the files first; line numbers move)

- `cli/src/daemon/memory-limits.ts`: `MEMORY_PRESSURE_LIMIT = 20` and `memoryReserveMb`.
- `cli/src/daemon/queue.ts`: `decideAdmission` returns `admit: false` for dependencies, for pressure at or over the limit, and for available memory under `minMemoryMb`. `decideHeavyAdmission` holds on pressure, on the running count against `heavyConcurrencyLimit` (cores and memory), and through `decideAdmission` on memory. `decideIdleHeavyAdmission` holds on pressure and on the idle floor (`idleFloorMb`). `memoryPressureReason` builds the text.
- `cli/src/daemon/delegate-admission.ts`: `decision: 'queued'` with `reasonCode: 'MEMORY_PRESSURE'` (line ~151) and `'INSUFFICIENT_MEMORY'` (~167); a parser for hold reasons (line ~419) lists both codes; lines ~474–488 format them.
- `cli/src/daemon/engine.ts`: classifies a reason into `MEMORY_PRESSURE` or `INSUFFICIENT_MEMORY` (lines ~402–409) and passes `pressureLimit` around (~2078).
- `cli/src/daemon/costs.ts` and `remote-job.ts`: `exit75Count` and an exit 75 for a heavy job that waited too long. `processes.ts` uses `exit 75` only when setting the OOM score fails; leave that.
- `cli/src/heavy.ts` and `cli.ts`: the heavy client waits for admission and prints the reason.
- Tests: `delegate-admission.test.ts`, `engine-admission.test.ts`, `engine-board.test.ts`, `fleet-board.test.ts`, `delegate-cli.test.ts`, `command-channel.test.ts`, `commands.test.ts`, and the SDK and API tests that mention the codes.

## Requirements

1. A launch is admitted when its dependencies are done, a worker slot is free, scope and claims allow it, and fair share allows it. Memory (available, reserve, observed external processes, pressure) is never a reason to queue it.
2. A heavy job is admitted when no more heavy jobs than the machine's core-based limit run (half the cores, at least one) and its class lease allows it (deploy and migrate stay exclusive). Memory and pressure never hold it. `heavyConcurrencyLimit` uses cores only.
3. Delete `MEMORY_PRESSURE_LIMIT`, `memoryReserveMb`, `idleFloorMb`, `decideIdleHeavyAdmission`, `memoryPressureReason`, the two reason codes and every place that formats or parses them. Remove the `exit75Count` path that counts memory waits and the heavy wait timeout that ends in exit 75; a heavy job that waits for another heavy job or a slot may still queue, with no time limit that fails it.
4. The board and `eight76 delegate` still say why a launch is queued, for the reasons that remain (slots, dependencies, fair share, claims, scope).
5. If the machine reports free memory under 5% of total, the daemon prints one warning line per launch ("low memory: <n> MB free; the kernel may end a worker") and admits the job anyway.
6. `GLOSSARY.md` and any help text drop the memory-hold wording.
7. Tests: update the existing ones; add a test that a launch and a heavy job are admitted with 0 MB available and pressure at 90%; a test that the warning appears; a test that the dependency, slot and class-lease holds still hold.

## Constraints

- Scoped tests only, from `cli/` and `sdk/` with `npx vitest run <paths> --maxWorkers=1`. No full typecheck or full suite; don't call `eight76 heavy` yourself.
- Don't touch `processes.ts` OOM score logic.
- Don't edit `/etc/876`, `CLAUDE.md` files or the installed build; the orchestrator rebuilds the installed CLI.
- Don't commit, push, switch branches, stash or reset.

## Verification

Scoped tests for every file you changed pass. List each command, result and observed or not run in the report.

## Deliverables

The changes, a list of every deleted symbol and reason code, and a report.
