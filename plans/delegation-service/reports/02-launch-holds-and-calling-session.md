# Launch holds and calling session report

Issue: PROJ-282. Status: implemented, not committed.

## What changed

- Holds now apply only to offline or draining machines, a pending `--after`, memory pressure, and too little memory. Fair share and the worker limit admit the launch and return `warnings: { code, message }[]` (`FAIR_SHARE`, `MACHINE_AT_CAPACITY`) on `LaunchAdmission`.
  Applied in `delegate-admission.ts`, `engine.ts` (including the start-time slot check), `queue.ts` (`decideAdmission`, `capacityWarnings`), the SDK protocol type and `execution-request.policy.ts` (`decideClaim` returns `warnings`).
- `delegate` resolves the parent as `--parent` (when it exists and is active), then the environment, then the native session, then starts an orchestrator session titled from the Brief. A missing or ended `--parent`, a started session and a token for another execution each print a warning. Output and `--json` carry `parent: { id, source }` and `warnings`.
- `resolveLaunchCapabilities` uses the token's own execution on a mismatch instead of failing.
- A low-quota note in `delegate` output ends with `launching anyway`.

## Checks

Run with the `PROJECTS_*` and `XDG_RUNTIME_DIR` variables unset; they point the daemon tests at the live daemon.

- `pnpm exec vitest run` on `delegate-admission`, `engine-admission`, `queue-admission`, `delegate-cli`, `delegations` in `cli`, `--maxWorkers=1`: all pass except one, below.
- `delegations.test.ts` "passes trusted write-access flags…": fails; it expects a log line "raised to trusted" that exists nowhere in the code at HEAD, so it fails without this change.
- `apps/api` `execution-request.policy.test.ts` and `execution-request.service.test.ts`: pass. `sdk` `execution-requests.test.ts`: pass.
- Typechecks: not run (host limit).

## Left

- The claim round on the server computes warnings but does not store or return them; only the CLI and daemon admission responses carry them.
- `sdk/src/execution-requests.ts` is unchanged (reason codes remain valid for existing records).
