# Workers launched in Rex terminal blocks

Issue: PROJ-994
Repository: 876-projects, branch `feat/rex-launch` from the branch holding Phase 3. Do not commit.
Decisions: D01 to D06, D09, D11. Read the Phase 1 report first. Before starting, confirm PROJ-999 is merged and check whether branch `wip/launch-holds-partial` changed the admission path; report what you found.
Read `cli/src/daemon/delegations.ts` (start path), `engine.ts` around `launch` (1738), `spawn` (2799), `cancel` (3190), `saveQueuedEnv` (1714), `finalizeEntry` (4001), and `processes.ts`.

## Objective

A launch profile can declare `runtime: 'rex'`. The daemon then starts the worker in its own Rex block through the normal queue and records its exit from Rex and from the exit file.

## Current code

- `LaunchRoute.runtime?: 'process' | 't3'` (`launch-target.ts:39`); `accounts.ts` (about line 1272) copies the install entry's runtime into the route.
- `delegations.ts:885` branches on `route.runtime === 't3'` and refuses `--after` and grants, because T3 holds credentials. Rex must not copy that branch: a Rex worker is a harness CLI with the same environment, token and queueing as a process worker.
- T3 skip-paths that Rex must NOT copy: `preflight.ts:1436,1437,1805`; `accounts.ts:1303,1435`; `delegation-access.ts:61`; `keepalive.ts:542`; `run-command.ts:461`; `usage-snapshot.ts:266,272`; `launch-target.ts:100`.
- `spawnManaged` returns `Spawned { pid, startTime, exited: Promise<{code, signal}> }`; `managedCommandWithExitFile` writes `runExitPath(id)`; `scopedWorkerCommand` adds the systemd scope.
- `Entry` in `state.ts` has `pid`, `startTime`, `t3Thread`, `exit: ExitRecord`.
- Start and stop sites for runtimes: `index.ts:75,483,667,820,1052`; `commands.ts:1128` filters sessions by provider; API `apps/api/src/modules/delivery/delivery.machine-service.ts:207,512` (stop path).

## Target shape

1. `LaunchRoute.runtime?: 'process' | 't3' | 'rex'`. An install entry or launch profile may set `runtime: 'rex'`. Default stays `process`.
2. `Entry.rexRef?: RexRef | null` (journal replay must restore it in `applyEvent`). No new journal event types: reuse `launch.spawned` and `process.exited`.
3. `cli/src/daemon/runtimes/rex.ts`, extending the Phase 3 client with:
   `run(input: { label: string; cwd: string; command: string[] }): Promise<{ ref: RexRef; pid: number | null; startTime: string | null }>` and `cancel(ref)`.
   Uses `rex run -s eight76 --shell=none --focus=false --json --label <executionId> --cwd <cwd> -- <command...>`, creating the `eight76` session if it does not exist.
4. In `Engine.spawn`, when `route.runtime === 'rex'`:
   - Build the command exactly as for `spawnManaged`, including `scopedWorkerCommand` (D06) and `managedCommandWithExitFile`.
   - Env by file only (D05): `saveQueuedEnv(id, env)`, then a wrapper `sh -c '. "$1"; rm -f "$1"; exec "$@"' -- <envfile> <command...>`. No `--env` flags.
   - Output tee to `runLogPath(id)` (D04), keeping the harness exit code.
   - Record `rexRef`, `pid`, `startTime`, journal `launch.spawned`.
   - Exit: the first of the Rex `child_exited` event and the exit file sets `Entry.exit = { at, code, known: true, signal, cause: 'exit', detail: null }` and journals `process.exited` once. Then `finalizeEntry` runs unchanged.
   - Rex unreachable at launch time: fail the launch as `startup_failed` with a clear message. Never fall back to the process runtime silently.
5. `cancel` for a Rex entry: `rex` close or kill of the block, then confirm exit as today (`cause: 'cancelled'`). Leftover processes handled as today.
6. `commands.ts:1128` and the start and stop sites in `index.ts`: treat `rex` deliberately (it behaves like `process` for listing; stop goes through `rex.cancel`).
7. API: `delivery.machine-service.ts` stop path sends Rex sessions to the daemon like process sessions, not like T3.
8. Admission unchanged: a Rex launch passes `previewAdmission` and counts toward slots and memory.

## Tests

- Unit: route with `runtime: 'rex'` keeps preflight, usage and keepalive (no T3 skip).
- Unit: env file is passed by path; the command array contains no env values.
- Unit: Rex event and exit file both arriving journal `process.exited` once.
- Unit: Rex unreachable gives `startup_failed` with no process fallback.
- Integration on powerhouse (manual, in the report): delegate a short real Brief with a Rex profile; show slot accounting on `eight76 fleet board`, the exit code in the session, cancel of a second run, `--after` queueing of a third, and a search for the delegation token in `rex block inspect --json`, `rex events` output, `rex capture` and `ps -eo args` returning nothing.
- Run `pnpm --filter @876/agent-runtime test <changed files>` and the API test file you changed.

## Out of scope

Recovery after restarts (Phase 5), UI.

## Report

Files, tests with output, the powerhouse run transcript summary (commands and results, no secrets).
