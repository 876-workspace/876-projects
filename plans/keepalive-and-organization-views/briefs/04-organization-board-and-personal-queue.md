# Organization board and live view, personal queue

Issue: PROJ-296. Decisions: D06, D07.
Repository: /root/wt/delegation-service (branch feat/delegation-service-defaults). Edit only there. Do not commit.
Read `AGENTS.md`, `cli/README.md` and the plan `plans/keepalive-and-organization-views/plan.md` first.
Never open or read token files: `oauth_creds.json`, `antigravity-oauth-token`, `.credentials.json`, or token fields in `auth.json`.
Write your report to `plans/keepalive-and-organization-views/reports/` and finish with the execution report.
Another worker may edit daemon keep-alive and account files. Don't edit `cli/src/daemon/keepalive.ts`, `buckets.*`, `account-profile.ts`.

## Objective
The board and live view show every member's work on shared machines, with owners and Issue claims. The queue and Fleet show only the viewer's own. The board JSON serves agents.

## Current code
- `apps/api/src/modules/delivery/delivery.fleet-access.ts`: `canSee(viewer, {ownerUserId, visibility})`.
- Board assembly: `grep -rn "observedProcesses" apps/api/src sdk/src cli/src | grep -v test` (server builder, SDK schema, `cli/src/daemon/fleet-command.ts` and `admission-board.ts` for the CLI output).
- Board JSON today: `machines[]` with `machineId, label, online, orchestrators[], observedProcesses[], requests[]`; requests carry full 64-character `accountRef`, `leaseId`, `attemptNumber`; processes carry `account` as a config path. No owner, no claims, no time.
- Queue endpoint: `apps/api/src/modules/execution-requests/`.
- Live view page: `web/src` (`grep -rln "live view\|LiveView" web/src`).

## Target shape
1. `canSee` gets a mode: `'fleet'` (today's rule) and `'board'`. In board mode, a member sees all organization members' items; another member's private machine is returned as `{machineId, label: 'Private machine', private: true, runningCount}` with no processes or requests.
2. Board JSON (SDK schema and server builder):
   - top-level `generatedAt` (ISO) and `claims[]` `{issueIdentifier, executionId, ownerUserId, ownerName, claimedAt, expiresAt}` for Issues with a live execution;
   - per machine `freeMemoryMb`, `slotsFree`, `acceptingWork` (false when memory pressure or full);
   - `ownerUserId`, `ownerName` on orchestrators and requests;
   - `accountRef` shortened to 12 characters; drop `leaseId`, `attemptNumber` and process `account` paths (use the account display name or harness).
3. Queue: the list endpoint and `eight76 queue` return only the viewer's requests.
4. Fleet page and `eight76 fleet status`: only the viewer's machines and accounts (fleet mode).
5. Live view: organization-wide like the board, each row showing its owner.
6. `eight76 fleet board` text: one line per machine with free memory and slots, then each orchestrator with owner and Issue.

## Tests
`canSee` both modes; board builder with two members and a private machine; queue filtering; JSON schema snapshot.

## Out of scope
Claim expiry rules (tracked separately).
