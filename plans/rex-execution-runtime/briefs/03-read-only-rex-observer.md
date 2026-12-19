# Read-only Rex observer in the daemon

Issue: PROJ-993
Repository: 876-projects, branch `feat/rex-observer` from the branch holding Phase 2. Do not commit.
Decisions: D01, D02, D03, D08, D09, D11. Read the Phase 1 report `plans/rex-execution-runtime/reports/01-rex-behaviour-trial.md` first; where it contradicts this Brief, follow the report and say so.
Read `cli/README.md`, `cli/src/daemon/runtimes/t3.ts`, `t3-probe.ts`, `cli/src/daemon/observer.ts` and PR #427's description (metadata-only telemetry line) first.

## Objective

When a worker runs inside Rex in a block labelled with a known executionId, Live View shows its exit code and time. Nothing is launched through Rex in this phase.

## Current code

- T3 adapter shape: `T3Session`, `T3Connector` in `runtimes/t3.ts`; version guard `createT3VersionGuard` in `t3-probe.ts`.
- Runtime events go out through the observer (`observer.ts`); warnings through `observer.warning`.
- Liveness: `isProcessAlive(pid, startTime)` in `watcher.ts`; heartbeats `queueHeartbeats` every `HEARTBEAT_MS = 60_000` in `heartbeat.ts`.
- Machine facts: `sdk/src/machines.ts` (`machineFactsSchema`).

## Target shape

New files:

- `cli/src/daemon/runtimes/rex-config.ts`: Rex binary path (default `rex` on PATH, override `EIGHT76_REX_BIN`), supported API revisions (31 to 31), `detectRex(): Promise<{ installed, version, apiRevision, supported } >` using `rex version`.
- `cli/src/daemon/runtimes/rex-client.ts`: a narrow client over the CLI with argument arrays (never a shell string), JSON parsing validated with zod, bounded output and a timeout per call:

```ts
export type RexRef = { serverId: string; sessionId: string; blockId: string }
export type RexBlockState = { ref: RexRef; label: string | null; alive: boolean; pid: number | null; pidStartTime: string | null; exitCode: number | null; exitedAt: number | null }
export type RexEvent =
  | { type: 'child_exited'; ref: RexRef; exitCode: number | null; at: number }
  | { type: 'program_status'; ref: RexRef; status: 'idle' | 'working' | 'blocked' | 'done' | 'error'; message?: string; at: number }
  | { type: 'block_closed' | 'session_destroyed'; ref: RexRef; at: number }
  | { type: 'unknown'; raw: unknown; at: number }
export type RexSession = {
  list(): Promise<RexBlockState[]>
  inspect(ref: RexRef): Promise<RexBlockState | null>
  events(signal: AbortSignal): AsyncIterable<RexEvent>
  close(): Promise<void>
}
```
  Unknown event types become `unknown` and are ignored, never thrown. Use the event and field names from the Phase 1 report.
- `cli/src/daemon/runtimes/rex-observe.ts`: started by the daemon only when `detectRex()` says installed and supported. On start and on every reconnect: `list()` first, then events. For each block whose label is a known executionId: emit runtime events with source `rex` (exit code, exit time, program status as activity). Blocks with other labels produce nothing (D09). Every 60 s, `list()` again to catch missed events.
- Machine facts gain `runtimes: [{ kind: 'rex', version, apiRevision, healthy }]` (D08), additive and optional in the SDK schema.

Rules:
- Rex unreachable: stop confirming, write no exit, warn once per outage (not per poll).
- A Rex exit never ends a session in this phase; it is a runtime event only. Process records the daemon owns are unchanged.
- No terminal content leaves the machine. Only codes, times, statuses and labels.

## Tests

- Recorded fixtures under `cli/src/daemon/runtimes/__fixtures__/rex/` from the Phase 1 output (creation JSON, event lines, list output).
- Parser: every fixture parses; an unknown event type yields `unknown`.
- Observer: exit for a known label emits one runtime event; unknown label emits none; duplicate event emits once.
- Reconnect: block exited while disconnected is found by `list()` and emitted once.
- Absent Rex: daemon start and a normal process launch behave as before (no warnings, no events).
- Run `pnpm --filter @876/agent-runtime test <changed files>`.

## Out of scope

Launching through Rex, cancel, recovery, UI changes.

## Report

Files, tests and output, and a manual check on powerhouse: run `rex run --label <a real executionId of a throwaway session> -- sh -c 'exit 4'` and show the event reaching the session's runtime summary.
