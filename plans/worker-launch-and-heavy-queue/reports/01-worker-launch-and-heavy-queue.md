# Report: worker launch, heavy queue and MCP build check

## Outcome

Complete with exceptions. The `heavy.enqueue` stall is reproduced and bounded, the generic CLI error is replaced, and the MCP "older than the API" message is traced to a real contract mismatch that is fixed. The Brief 404 does not reproduce, and the cause of the `delegation.start` stall is not confirmed.

## What changed

- `sdk/src/agent-daemon/http-api.ts`: every daemon API call now ends when its caller's signal fires, even if the credential step or the request never answers.
- `sdk/src/agent-daemon/http-api.test.ts`: two tests, one for a credential that never answers and one for a request that never answers.
- `cli/src/api-error.ts`: new `describeApiError`, which prints code, message, rejected field and description.
- `cli/src/api-error.test.ts`: tests for it.
- `cli/src/cli.ts`, `cli/src/daemon/run-command.ts`: `eight76 delegate` and `eight76 run` use `describeApiError` for API errors instead of `Error: <message>`.
- `cli/src/daemon/run-command.test.ts`: expected line updated to the new format.
- `apps/api/src/http/error-handler.ts`: an uncaught `ZodError` now returns `projects/invalid-request` with the rejected field, description and issues, and logs them as `zod_validation_failed`. It used to return the bare "The request could not be processed." with no log.
- `apps/api/src/http/__tests__/error-handler.test.ts`: test updated to match.
- `apps/api/src/modules/delivery/delivery.context-service.ts`: the Run handoff returns `object: 'projects.run-handoff'`, the value the SDK schema, the MCP and the MCP tests expect. It returned `'projects.handoff'`. The payload type now derives from the SDK `RunHandoff` type so the two cannot drift.

## Issues closed

- **PROJ-239 (heavy queue):** reproduced against the live daemon. `heavy.enqueue` without an `executionId` answers in 20 ms. With any `executionId`, including a nonexistent one, it never answers. The handler waits on the Execution lookup (`api().session`), and that lookup was not bounded when the credential step stalled. Proving tests: the two new `http-api.test.ts` tests. The live cause inside the running daemon was not observed. I could not restart it or attach to it, and its build (`abd0ee95`) predates this tree. Retest after the daemon restart (see Release steps).
- **PROJ-238 (CLI launch):**
  - Generic error: fixed. It was `projects/invalid-request` from the API's terminal `ZodError` handler, which hid the field. Proving tests: `cli/src/api-error.test.ts` and `apps/api/src/http/__tests__/error-handler.test.ts`.
  - Brief 404: not reproduced. `GET /v1/organizations/<org>/delivery/briefs/impbrf_01a22f79…` returned 200 with the Brief using this machine's credentials. The code path (`guardBrief`, then `planService.retrieveBrief`) returns 404 only when the Brief is not in the organization's tenant. I changed nothing for it. It was likely a plan-import timing or an older deployed API.
  - `delegation.start` timeout: not confirmed. `eight76 run … --brief …` also hung until my 60 s timeout killed it. It shares the daemon API path with the heavy stall and may share the cause. The fix above bounds the daemon's API reads, but I did not prove it for `delegation.start`.
- **MCP build check:**
  - `projects_context` run section: `GET …/runs/<id>/context/compact` returns 400 `projects/invalid-request` on the Invoice Run. This is the server building a compact payload that fails its own `compactRunContextSchema.parse` (`delivery.context-service.ts:405`). The cause is not found. With the handler change, the response now names the failing field.
  - `projects_context` handoff section: the API returned `projects.handoff` and the SDK expects `projects.run-handoff`, so the MCP showed "older than the Projects API". Fixed in the API. Test: I validated the live payload against `runHandoffSchema` and the only issue was that `object` value. I added no permanent API test because the handoff route has only a DB integration test.
  - The version gate itself is not wrong. `MIN_CLIENT_VERSION` is `0.0.0`. The message comes from `mcp/src/format.ts`, which labels every `projects/invalid-response` as "MCP older". The deployed API reports `commit: null` on `/health`, so the MCP cannot tell which side is older. The installed MCP build is `7e1baa20`, `origin/main` is `92d35193`, and the hostbox API is deployed from an earlier main by the deploy-once rule. I did not change that wording.

## Checks

- `cd sdk && flock /tmp/876-checks.lock pnpm exec vitest run src/agent-daemon/http-api.test.ts`: 6 passed.
- `cd cli && … vitest run src/api-error.test.ts src/delegation.test.ts src/daemon/delegate-cli.test.ts src/daemon/run-command.test.ts src/cli.test.ts`: first run had 2 failures from the old `Error:` wording. After updating `run-command.test.ts`, `run-command`, `cli` and `delegate-cli` tests passed (82). I did not re-run the full first set after the fix.
- `cd apps/api && … vitest run src/http/__tests__/error-handler.test.ts`: 2 passed.
- `cd cli && pnpm exec tsc --noEmit`: errors exist in files I did not touch (`proc-scan.ts`, `root-sandbox.test.ts`, `hook-lineage.test.ts`). None in the files I changed.
- `cd apps/api && pnpm exec tsc --noEmit`: **not run to completion**. It ran out of heap at 2 GB. The `RunHandoff` type change is unchecked by `tsc`.
- `sdk` typecheck: not run.

## Release steps

1. Local CLI and MCP: rebuild with `pnpm --dir /root/wt/agent-tools-main agent-tools:build` after the PR merges to main.
2. Daemon: restart it so it picks up `http-api.ts`. The running daemon is build `abd0ee95`. Then retest `eight76 heavy --class check -- echo hi` from a session with an Execution id, and `eight76 run … --brief …`.
3. Hostbox API: needs a release for the handoff `object` fix and the `ZodError` response. Follow the deploy-once rule. After release, call `projects_context` with the run and handoff sections. The run section should then name the field that fails in `context/compact`. That field is the next fix.

## Deviations

- I ran read-only live probes: `eight76 heavy`, `eight76 run` (killed at 60 s), raw daemon socket calls, a service-token exchange and GETs of a Brief, a Run, its handoff and its compact context. The killed `eight76 run` may have created an Execution record. I did not check. Two `heavy.enqueue` probes were admitted and their owners exited, so the daemon drops them.
- I ran `git fetch origin main` in `/root/wt/agent-tools-main` to read `origin/main`. It changed remote-tracking refs only.
- A throwaway vitest probe file was created in `sdk/src` and deleted before finishing.

## Noticed, not changed

- The daemon log shows `eight76 software sync --repo /root/projects/876-projects --branch origin/main` failing every 5 minutes since the 2026-12-01 local tools refresh.
- The API `/health` returns `commit: null` on hostbox, so no client can compare builds.
- `mcp/src/format.ts` maps every `projects/invalid-response` and any `ZodError` to "MCP build is older", which misleads when the API is the older side.
- `eight76 daemon status` recommends a rebuild: installed tools `7e1baa205032`, repo `92d3519302c6`.
- `context/compact` returning 400 for a server-side payload failure should arguably be a 500.
