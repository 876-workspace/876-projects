# Board JSON, board text and the organization live view

## What changed
- `executionBoard` (`execution-request.service.ts`) filters with `canSee(..., 'board')`. Another member's private machine returns `redactPrivateMachine` output plus `online` and `requests: []`; `runningCount` is its running requests plus orchestrators.
- Board JSON (`sdk/src/execution-requests.ts`): adds `generatedAt`, `claims[]`, per machine `freeMemoryMb`, `slotsFree`, `acceptingWork`, and `ownerUserId`/`ownerName` on orchestrators and requests. `accountRef` is 12 characters. `leaseId`, `attemptNumber` and process `account` are gone from the board; the claim path still uses `leaseId` on `ExecutionRequest`.
- `eight76 fleet board`: one line per machine with free memory and slots, owner on each orchestrator and request, claim lines, private machines as a count. `--json` is now compact.
- Live view (`agents-page.tsx`): default scope is Organization; the scope button reads "Mine". Owner shows as the group heading per person, which already existed.

## Limits
- `slotsFree` uses the daemon's default cap (half the cores, 2 GB per worker) computed from the machine's facts. The server does not store a `maxWorkers` set in machine.json, so such a machine can show the wrong count.
- Claim `expiresAt` is always null (claim expiry is out of scope).
- Owner name comes from live claims; an orchestrator without a claim has `ownerUserId` but a null name.
- I did not verify that `/api/agent-sessions` returns other members' sessions; I found no user filter in the agent-sessions module.

## Checks
- `vitest --maxWorkers=1` in `apps/api` on `execution-request.service.test.ts` and `delivery.fleet-access.test.ts`: 24 passed (observed).
- `cli` `fleet-board.test.ts`: 10 passed (observed).
- `sdk` `execution-requests.test.ts`: 4 passed (observed). `fleet-digest.test.ts` has 1 failure ("claude exhausted" line format), in an area I did not touch (observed; not checked against a clean tree).
- Live view `group-by-user.test.ts` and `agents-page.test.tsx`: 44 passed (observed).
- Typechecks: not run (per Brief).
- Prettier was run on the changed files; it reformatted parts that were not mine, which enlarges the diff.
