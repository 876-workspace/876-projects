# Suggested machine for heavy work

## Objective

An agent whose command has to wait learns where it would fit, and a worker starts on the machine with the most room.

## Scope

Read D08 first.

- `cli/src/daemon/queue.ts`, `cli/src/heavy.ts` (`heavy.fleet` already gives other machines), `cli/src/guard/runner.ts`
- `cli/src/daemon/delegate-admission.ts`, `cli/src/daemon/launch-recipe.ts`, the machine choice of `eight76 delegate`
- `sdk/src/machines.ts`

## Requirements

### 1. One function

```ts
export function suggestMachine(input: {
  machines: readonly MachineRoom[]
  neededMb: number
  from: string
  needs?: { harness?: string; account?: string; repositoryId?: string }
  now: number
}): { machineId: string; label: string; freeMb: number; reason: string } | null
```

- `MachineRoom` holds free memory less expected growth and reserve (Phase 3), running workers, worker slots, installed tools, signed-in accounts, repositories and the age of the sample.
- A machine is left out when its last heartbeat is older than 2 minutes, it drains, it has no free slot (for workers), its disk is above 90%, or it lacks something in `needs`.
- The machine with the most free memory wins. It must have at least 1 GB more than the current one, else the current one stays.

### 2. A waiting command

Add one sentence to the first waiting line: `powerhouse has 18 GB free: eight76 heavy --on powerhouse --commit HEAD -- pnpm typecheck`.

- Only when the repository exists there and the command is one that `heavy --on` accepts.
- With uncommitted changes the sentence is: `powerhouse has 18 GB free, for work that is pushed.`

### 3. A new worker

- `eight76 delegate` without `--machine` and without `--cwd` uses `suggestMachine` with `needs`.
- With a working directory of this machine the worker stays here, and a line says when another machine has more room.
- The answer names the machine and the reason, also with `--json`: `machineChoice: { label, reason }`.
- `--machine` always wins.

## Constraints

- In `off` nothing changes. In `watch` the choice is recorded and not used.
- Nothing is moved, copied or pushed by itself.

## Out of scope

Copying uncommitted work to another machine.

## Verification

- Tests of `suggestMachine`: an old heartbeat, a missing tool, a difference below 1 GB, a full disk.
- A test of `delegate` with and without a directory.
- The typecheck of `sdk` and `cli`.

## Deliverables

The code, a changeset, and `reports/08-suggested-machine.md`.
