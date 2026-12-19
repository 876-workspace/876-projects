# Rex event forwarder

Issue: PROJ-994
Repository: 876-workspace/876-projects, branch `feat/rex-event-forwarder` from `origin/main`. Do not commit.
Parent: Phase 4 (`04-workers-in-rex-blocks.md`). This child delivers only the client and the forwarder, so Live View sees Rex workers now. Launching through Rex (`eight76 delegate` with `runtime: 'rex'`) stays in Phase 4 and waits for Phase 3 recipes.
Decisions: D01, D02, D04, D08, D09, D11, D15. Read `plans/rex-execution-runtime/reports/01-rex-behaviour-trial.md` first (branch `plan/rex-execution-runtime`) and follow it where it differs from this Brief.
Read `cli/src/daemon/runtimes/t3.ts`, `t3-probe.ts`, `cli/src/daemon/observer.ts`, `cli/src/daemon/heartbeat.ts`, the outbox code in `cli/src/daemon/`, `cli/src/daemon/hook.ts`, `cli/src/daemon/recovery-report.ts`. Rex 1.0.1 is installed on this machine (`rex`, server on `/run/user/0/rex/server.sock`; set `XDG_RUNTIME_DIR=/run/user/0` if needed).

## Objective

A forwarder inside `eight76 daemon run` reports every Rex block that belongs to 876 work (start, heartbeat, exit with code, loss, program status) to Projects, so Live View shows Rex workers and their real exits whether or not the agent reports itself.

## Rex client

`cli/src/runtimes/rex-client.ts`: a narrow client over the `rex` CLI. Argument arrays only (no shell), zod-validated JSON, bounded output, a timeout on every call. Methods: `version()`, `list()`, `inspect(ref)`, `process(ref)` (`rex block call -b <ref> process`, gives pid and `last_exit`), `events(signal)` (streams `rex events --all --json`), `close(ref)`. Unknown event types and fields are ignored, never thrown.

## Forwarder

`cli/src/runtimes/rex-forwarder.ts`, started by `eight76 daemon run` when `rex` is on PATH and its server answers. It runs beside the existing engine; it does not launch anything.

- Which blocks: a block whose label is an execution id (`agex_...` or `offline-...`), or a block whose process environment carries `REX_BLOCK` and that a hook-registered session named on start (D09). Add `REX_BLOCK` (from the environment) to what the session-start hook sends. Ignore every other block.
- On start and every reconnect: `list()`, then follow `events`. Every 60 s, `list()` again. Events have no replay: a missed exit is read from `process(ref).last_exit` on the kept-open block.
- A block whose child pid differs from the one first seen is a restored shell, not the worker (D15).
- `events` ending with `server went away` means the Rex server restarted: report every tracked running block on this machine as lost (D15).
- Send through the existing outbox (so a Projects outage loses nothing): started (pid, block ref, label), heartbeat for live blocks, exited with code and time (kill -9 shows `exit_code -1` and "signal: killed"), lost, and program status (OSC 7501 `state`, `kind`, `progress`, `id`, `app`) as runtime-only activity (D02). Use the existing runtime status and session endpoints with `runtimeBinding.provider = 'rex'` (merged in Phase 2: `'rex'` is a runtime-only source). If the server rejects an exit as `runtime-status-terminal`, keep it in the outbox log as rejected; PROJ-999 will make the server accept it.
- Rex unreachable: send no exits; mark the machine's Rex runtime unhealthy once; reconcile with `list()` after reconnect.
- Machine facts: add `{ kind: 'rex', version, apiRevision, healthy }` to the machine's runtimes (D08); refuse to run with a Rex version outside the pinned range (D11: 1.0.x, API revision 31) and say so once.

## Tests

- Fixtures recorded from this machine under `cli/src/runtimes/__fixtures__/rex/` (list, inspect, process, a run of events covering start, exit 0, exit 3, kill -9, program status, server restart).
- Client: argument arrays, zod rejects malformed output, unknown events ignored, timeouts.
- Forwarder: adopt by label, adopt by `REX_BLOCK`, ignore other blocks, one exit per block, missed exit found by `list()`/`process()`, restored-shell pid change, server-went-away marks lost, outbox used.
- Run only these test files and `npx tsc --noEmit -p .` in cli (and sdk if touched).
- Manual on this machine: build the CLI (`pnpm --filter <cli package> build` in your worktree only), run your forwarder once against a real block (`rex run --shell=none --keep-open --json --label offline-forwarder-test -- sh -c 'sleep 5; exit 3'`) with Projects writes pointed at a dry-run sink, and show the started and exited(3) messages it would send. Close the test block afterwards.

## Report

Write `/root/forwarder-report.md`: files, tests with output, the manual run, anything left for Phase 4.
