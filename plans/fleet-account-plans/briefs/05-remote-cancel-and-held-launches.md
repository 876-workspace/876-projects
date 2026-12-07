# Make remote cancel end pending launches and name held launches

Issue: PROJ-706 · Plan: Fleet account plans, machines and installed tools, Phase 5 · Worker: Gemini Neon high

## Objective

Cancel from any machine ends a remote execution and its pending daemon command; a restarted daemon never starts a command for an ended execution; `daemon start` reports success truthfully; `delegate` says why a remote launch is held.

Where you work: main checkout `/root/projects/876-projects`, branch `fix/ai-catalogue-current-data`. The tree is shared with other workers: never run `git checkout/switch/stash/reset/clean/commit`, and change only the files this Brief names (plus their tests). Read `plans/fleet-account-plans/plan.md` and its decisions first.

## Current code

- `cli/src/daemon/commands.ts:1180-1225` cancel: tries the local daemon, then `api.endUnowned`; prints "is not running here, and the server did not end it." when the server refuses.
- `cli/src/daemon/command-channel.ts` (~line 60-80): daemon polls and starts server commands (`dcmd_…`).
- `cli/src/daemon/commands.ts:205-220` `daemon start`: `ensureDaemon` then a single `ping`; prints "could not be started" if the first ping fails although the daemon comes up seconds later.
- Server side: grep `endUnowned` and the daemon command model in `apps/api/src/modules/delivery/` (machine commands, `dcmd`).

## Target

1. Server `endUnowned` (or a new `cancelExecution`) ends an execution that is `queued`/`pending`/`running` with a remote owner: marks it cancelled and marks its pending machine command `cancelled`; for a running remote worker it creates a `cancel` machine command for the owning daemon. Returns what it did.
2. `command-channel.ts`: before starting a command, re-read its execution; skip and acknowledge commands whose execution is ended or cancelled. On daemon start, drop such commands.
3. `daemon start`: retry `ping` for up to 10 s (every 250 ms) before reporting failure.
4. `delegate`: when the launch is held because the target daemon has not polled for > 60 s or reports a stale build, print `held: <machine> daemon not polling since <time>` / `held: <machine> daemon build is stale`.

## Tests

Server test: cancel a pending remote execution → execution cancelled and command cancelled. command-channel test: command for an ended execution is skipped. daemon start test with ping succeeding on the third try. delegate hold message test.

## Done when

`pnpm vitest run apps/api/src/modules/delivery` and `cd cli && pnpm vitest run` for the touched tests pass.
