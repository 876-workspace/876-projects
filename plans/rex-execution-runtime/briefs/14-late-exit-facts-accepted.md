# Late exit facts accepted after the server ends an execution

Issue: PROJ-999
Repository: 876-projects. Branch `fix/late-exit-facts` (already created from `main` at ade25eeed). Commit on it and open a PR into `main`. Do all the work yourself; do not delegate to other agents or to Claude Code.

## Why

Phase 4 sends every Rex exit through a forwarder. Exits can arrive after the server has already ended the execution: it marked it `lost` (daemon heartbeat gap), `startup_failed` (no startup confirmation) or `interrupted`. Today the server rejects those facts with `projects/runtime-status-terminal`, so the real exit code and time are dropped. On 2026-12-03 six false `startup_failed` results on hz-main lost their real exits this way, and the daemon journal shows 22 `runtime-status-terminal` retries.

## Current code (main)

- `apps/api/src/modules/delivery/delivery.runtime-service.ts` around :440-520: the runtime status update calls the repository; `result.kind === 'terminal'` returns `projects/runtime-status-terminal` (:488-495). Read the repository method it calls to see how `terminal` is decided.
- `apps/api/src/http/errors.ts:894`: the error definition.
- `cli/src/daemon/offline-executions.ts:321`: the daemon already swallows that error code for offline syncs (so the exit is silently lost).
- Execution reports: a synthetic recovery report is written when a worker ends without one; find where (`Recovery report (synthetic)`).

## Target behaviour

| Current status (set by server) | Late fact arriving | Result |
| --- | --- | --- |
| `lost`, `startup_failed`, `interrupted` | `exited` with exit code and time | Accepted. Execution records the real exit code, `exitedAt`, and moves to the status an on-time exit would have given (`exited`/finished, or failed for a non-zero code), keeping the earlier server verdict in history (activity entry "corrected by late exit fact"). The recovery report, if any, gets a note with the real exit. |
| Same | Another non-exit runtime status (`running`, heartbeat) | Still rejected with `runtime-status-terminal` |
| `exited`/finished by a real exit | Any second exit | Idempotent: same exit code → 200 with no change; different code → rejected |
| Ended by the user (cancel) | Late exit | Accepted for the exit code and time only; status stays cancelled |

Keep the change inside the delivery runtime service and repository. Trust rules: the late fact is runtime-only evidence (see `sdk/src/runtime/trust.ts`); it must not satisfy verification or completion on its own.

Then remove the swallow in `cli/src/daemon/offline-executions.ts:321` so a real rejection surfaces, keeping the code path for the still-rejected cases.

## Tests

Add API tests next to the runtime service tests for every table row, and a CLI test for the offline sync change. Run only those test files plus `pnpm --filter <api package> exec tsc --noEmit` and the CLI typecheck. Do not run full suites.

## Report

Write `plans/rex-execution-runtime/reports/14-late-exit-facts-accepted.md` on the branch: what changed, each check with its command and result, anything left.
