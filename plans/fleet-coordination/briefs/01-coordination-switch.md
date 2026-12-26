# Coordination switch

## Objective

One setting turns machine coordination off, to watch, or on, and each part of the code asks one function for it.

## Scope

Read D02 and D03 first.

- `sdk/src/preferences/catalog.ts`, the preferences group list and its settings screen
- `cli/src/daemon/machine.ts` (`MachineConfig`, near line 104)
- `cli/src/daemon/coordination.ts`, new
- `cli/src/daemon/index.ts`, `cli/src/daemon/machine-monitor.ts`
- `sdk/src/machines.ts` (`machineHeavySnapshotSchema`)
- `cli/src/integration/hook-run.ts`, the fleet digest text
- `cli/src/help.ts` and the fleet commands

## Requirements

### 1. Preferences

Add the group `fleet`, "Machines", and two entries with `definePreference`, copying the shape of `usage.keepAlive.allowed`:

| Key | Type | Default | Scopes | Agent visible |
| --- | --- | --- | --- | --- |
| `fleet.coordination` | `off`, `watch`, `on` | `off` | organization | No |
| `fleet.coordinationWaitSeconds` | Integer, 0 to 900 | 180 | organization | No |

Labels: "Machine coordination" and "Longest wait for memory". Description of the first: "Agents share each machine's memory. Watch records what would happen. On lets heavy commands wait a short time for memory and limits each one."

The settings screen for preferences renders both with its existing controls. The integer needs a number field; reuse the one of the budget row.

### 2. Machine override

`MachineConfig` gets `coordination?: 'off' | 'watch' | 'on'`. Any other value in the file is ignored, with one line in the daemon log.

### 3. One source in the daemon

```ts
export type CoordinationMode = 'off' | 'watch' | 'on'
export type Coordination = {
  mode: CoordinationMode
  waitMs: number
  source: 'machine' | 'organization' | 'default'
}
/** The last known setting. Never throws and never waits for the network. */
export type CoordinationSource = { current(): Coordination; refresh(): Promise<void> }
export function createCoordinationSource(input: {
  machine: () => Promise<Pick<MachineConfig, 'coordination'>>
  preferences: () => Promise<{ mode?: unknown; waitSeconds?: unknown } | null>
  file: string
  now?: () => number
  warn?: (message: string) => void
}): CoordinationSource
```

- `refresh` runs at the start of the daemon and with each machine heartbeat, at most once in 60 seconds. Read the preferences as `cli/src/daemon/keepalive-command.ts` near line 35 does.
- The last answer of the organization is kept in `~/.876/daemon/coordination.json`, mode 0600. Without an answer the kept value stays. Without a kept value the mode is `off`.
- The machine override wins over the organization, for the mode only.

### 4. Daemon call

Add `coordination.status` to the daemon protocol in `sdk/src/agent-daemon/protocol.ts`. Parameters: none. Result: `Coordination`. The guard and the hooks use it later.

### 5. What people and agents see

- `eight76 fleet status` prints one line: `Coordination: on (organization), waits up to 180 s`. With `off` it prints `Coordination: off`.
- The machine snapshot carries `coordination: { mode, source }`, optional, so that the Fleet page can show it later.
- The fleet digest that hooks add to a root session gets one line only in the mode `on`: `Heavy commands share this machine's memory. They start by themselves when memory is free, after 180 s at the latest. Run them as usual.`
- In `off` and `watch` no text for agents mentions coordination.

## Constraints

- No behaviour changes in this phase except the lines above.
- No version fields. No environment variable as a second switch.

## Out of scope

The guard, the queue and messages.

## Verification

- A test of `createCoordinationSource`: the override wins, an unreachable API keeps the last value, a broken file gives `off`.
- A test that the digest holds the line only with `on`.
- The preferences tests, and the typecheck of `sdk`, `cli`, `apps/api` and the web app.

## Deliverables

The code, a changeset, and `reports/01-coordination-switch.md`.
