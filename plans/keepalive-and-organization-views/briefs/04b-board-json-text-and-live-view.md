# Board JSON, board text and the organization live view

Issue: PROJ-296. Items 2, 5 and 6 of Brief 04 (`04-organization-board-and-personal-queue.md`, read it). Items 1, 3 and 4 are done: `canSee(viewer, item, mode)` in `apps/api/src/modules/delivery/delivery.fleet-access.ts` has `'board'` mode and `redactPrivateMachine`. Do not commit.

## Steps
1. Board builder `executionBoard` in `apps/api/src/modules/execution-requests/execution-request.service.ts`: filter with `canSee(..., 'board')`; replace another member's private machine with `redactPrivateMachine`.
2. Board JSON (builder and the SDK schema it returns): add `generatedAt`, `claims[]`, per machine `freeMemoryMb`, `slotsFree`, `acceptingWork`, and `ownerUserId`/`ownerName` on orchestrators and requests; shorten `accountRef` to 12 characters; drop `leaseId`, `attemptNumber` and process `account` paths (Brief 04 item 2 has the exact shape).
3. `eight76 fleet board` text (`cli/src/daemon/fleet-command.ts`, `admission-board.ts`): one line per machine with free memory and free slots, then each orchestrator with owner and Issue.
4. Live view page (`grep -rln "LiveView\|live view" src web/src 2>/dev/null`): organization-wide like the board, owner on each row.

## Tests
Board builder with two members and a private machine; JSON schema snapshot; board text formatting. vitest with `--maxWorkers=1` next to changed files. Skip typechecks.

Report: `plans/keepalive-and-organization-views/reports/04b-board-json-text-and-live-view.md`, short.
