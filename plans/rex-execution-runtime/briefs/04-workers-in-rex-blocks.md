# Rex launches and the event forwarder

Issue: PROJ-994
Repository: 876-projects, branch `feat/rex-forwarder` from the Phase 3 branch. Do not commit.
Decisions: D01 to D06, D08, D09, D11, D15. Read the Phase 1 report first; follow it where it differs from this Brief. Confirm PROJ-999 is merged.
Read `cli/src/daemon/runtimes/t3.ts`, `t3-probe.ts`, `cli/src/daemon/observer.ts`, `cli/src/daemon/heartbeat.ts`, the outbox code in `cli/src/daemon/`, and the hook registration path (`cli/src/daemon/hook.ts`).

## Objective

`eight76 delegate` starts the recipe in a Rex block, and a forwarder on each machine reports every Rex session's start, exit, activity and usage failures to Projects.

## Runner

- `cli/src/runtimes/rex-client.ts`: narrow client over the `rex` CLI with argument arrays, zod-validated JSON, bounded output and timeouts. `run`, `list`, `inspect`, `events(signal)`, `close(ref)`, `wait(ref)`. Unknown event types are ignored, never thrown.
- `eight76 delegate` for `runtime: 'rex'`: fetch the recipe, ensure session `eight76` exists (`rex new eight76`), write the env file, then `rex run -s eight76 --shell=none --keep-open --focus=false --json --label <executionId> --cwd <cwd> -- sh -c '. "$1"; rm -f "$1"; exec "${@:2}"' _ <envFile> <command...>`. Remote machine: the same through `rex -S <machine>`. `--after`: `rex wait` on each dependency block first.
- Right after creation, read the child pid with `rex block call -b <block> process` (creation JSON has no pid). `--wait` exit code 2 is the child's only if stdout holds the creation JSON.
- Report the block reference and pid to Projects (`runtimeBinding.provider = 'rex'`, authority `projects`).

## Forwarder

- `cli/src/runtimes/rex-forwarder.ts`, run by `eight76 daemon run` in place of the launch engine when the machine's runtime is `rex` (the old engine stays for `none` until Phase 10).
- On start and each reconnect: `list()`, then `events`. Every 60 s, `list()` again. Events have no replay (Phase 1 row 8): a missed exit is read from `rex wait` or `process.last_exit` on the kept-open block, then the block is closed.
- A block whose child pid differs from the recorded one is a restored shell, not the worker (D15).
- `rex events` exiting with `server went away` means the Rex server restarted: end every running session on that machine as lost (D15).
- Adopt blocks per D09: label is an execution id, or a hook-registered session carries `REX_BLOCK` (add `REX_BLOCK` to what the hook sends on session start).
- Program status (OSC 7501) carries `state`, `kind`, `progress`, `id`, `app`; `msg` and `title` produced no event in Phase 1.
- Send: started, heartbeat for live blocks, exited with code, program status as activity (D02), and output classifications (D04) such as quota exhausted or auth needed, which also update the account's usage state in Projects.
- Rex unreachable: send nothing about exits; mark the machine's runtime unhealthy once; reconcile after reconnect.
- Machine facts: `runtimes: [{ kind: 'rex', version, apiRevision, healthy }]` (D08); version guard (D11).
- Deliver through the existing outbox so a Projects outage loses nothing.

## Tests

- Recorded fixtures from Phase 1 under `cli/src/runtimes/__fixtures__/rex/`.
- Runner: command array has no env values; env file mode 0600; `--after` waits.
- Forwarder: adopt by label, adopt by `REX_BLOCK`, ignore other blocks, one exit event per block, missed exit found by `list()`, quota-exhausted output marks the account.
- Manual on powerhouse (report): delegate a short real Brief through Rex; show it in Live View with its exit code; search `rex block inspect --json`, events and `ps -eo args` for the token (none).

## Report

Files, tests with output, the manual run summary.
