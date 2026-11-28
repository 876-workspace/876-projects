# PROJ-181 daemon part: report

Worktree `/root/wt/proj168`, branch `fix/proj-180-agy-end-tracking`. Nothing was committed. This run finished the work of an earlier worker that ran out of quota. I reviewed its uncommitted diff against the brief, found every point implemented with tests, and ran the checks.

## Points

1. **No stop on refusal.**
   - Worker preamble, `ACTIVE_LINE` and `GUIDANCE_NUDGE` now say: if 876 refuses a call or is unavailable, keep working and note the problem in the report. See `cli/src/daemon/delegations.ts:183`, `cli/src/integration/hook-run.ts:341`, `cli/src/integration/hook-config.ts:10`.
   - Hook calls (`ensureSession`, `connected`, `update`, `recover`) swallow 876 errors, so a refusal can't abort a hook.
   - `cli/src/end-reason.ts` (`isEight76RefusalLine`) stops 876 refusal lines from being classified as harness quota, auth or permission failures. `cli/src/daemon/engine.ts` startup evidence ignores them too. A refusal never ends a worker.
2. **Running but unobserved.**
   - `classify.ts:126-140` returns `startup_failed` only when the process never started, or died with a failure during startup. A refused observer on a live or cleanly exited process is `exited`/running.
   - `engine.ts` has `markObserverRefused` and `markObserverRegistered`, with `observer.refused` and `observer.registered` journal events in `state.ts`.
   - Status and `commands.ts` show `running (unobserved)`.
3. **Log once.**
   - New `cli/src/daemon/taps/observer-retry.ts`: per-worker log-once and backoff (5s doubling to a 300s cap).
   - Used in `delegations.ts` (tap runtime), `index.ts` (direct watchers) and `taps/attach.ts` (`warnOnce` is once per worker; 401/403 retry quietly).
4. **Headless access.**
   - Chosen approach: force trusted access, not refuse. A headless launch has nobody to approve writes, and the existing access model already maps trusted to `TRUSTED_ACCESS_FLAGS`.
   - `headlessAccessFor` in `harnesses/command.ts` is used by `delegations.ts` and `offline-launch.ts`. `TRUSTED_ACCESS_FLAGS` moved to `harnesses/command.ts` and is re-exported from `run-command.ts`. The flag is not added twice.
   - `profiles.ts` `checkStandardAccessWarning` makes `eight76 profiles add` warn on standard access for Claude and Codex.
5. **Leftover processes.**
   - `engine.ts` `leftoverGraceMs` defaults to 120000. `PROJECTS_LEFTOVER_GRACE_MS` configures it (`daemon/index.ts`) and `options.timing` overrides it.
   - When the leader has exited and descendants remain past the grace period, the engine logs the processes and calls `beginStop` (SIGTERM, then SIGKILL after `killGraceMs`). `maxRuntimeMs` also stops leftovers.
   - The Execution ends with the leader's exit status. The stopped processes are recorded in `ExitRecord.leftoverProcessesStopped`, the end notice and `endDetail`, and the metadata (`notices.ts`).
6. **Tests.** Added or extended in `classify.test.ts`, `delegations.test.ts`, `engine.test.ts`, `commands.test.ts`, `offline-launch.test.ts`, `profiles-cli.test.ts`, `taps/attach.test.ts` and `integration.test.ts`. I did not re-run each test against the old code to confirm it failed first; I inherited them from the earlier worker. No test was deleted, skipped or loosened. The diff adds no skip, and the 1 skipped test in the run was not touched.

## Checks

| Command | Result |
| --- | --- |
| `cd cli && eight76 heavy --class check -- npx tsc --noEmit -p .` | Observed: no errors |
| `eight76 heavy --class test -- npx vitest run src/daemon src/end-reason.test.ts src/integration --maxWorkers=1` | Observed: 81 files passed, 943 tests passed, 1 skipped |
| `eight76 heavy --class check -- npx eslint <changed files>` | Observed: 3 errors and 1 warning, all on lines this change did not touch. These are `prefer-const` at `daemon/index.ts:168-169` and `taps/attach.ts:795`, and an unused `usageAccountLabel` at `delegations.ts:83`. Nothing new from this work. |

## Left

- The failing-first order wasn't re-verified (see point 6).
- The 4 lint findings above are pre-existing and I left them.
- The running daemon was not touched.
