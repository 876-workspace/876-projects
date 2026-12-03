# Board access modes and the viewer's own queue

Issue: PROJ-296. Part of Brief 04 (organization board and live view, personal queue): items 1, 3 and 4 only.
Repository: /root/wt/delegation-service (branch feat/delegation-service-defaults). Edit only there. Do not commit.
Never open token files: `oauth_creds.json`, `antigravity-oauth-token`, `.credentials.json`, token fields in `auth.json`.
Other workers are editing `cli/src/daemon/accounts*`, `cli/src/daemon/delegations.ts`, `cli/src/harness*`, `sdk/src/machines*`, `apps/api/src/modules/delivery/delivery.machine-*` and `sdk/src/fleet-digest.ts`. Do not edit those files, the board builder, or the board JSON schema.

## Steps
1. Open `apps/api/src/modules/delivery/delivery.fleet-access.ts`. `canSee(viewer, {ownerUserId, visibility})` is today's rule. Add a third argument `mode: 'fleet' | 'board'`, default `'fleet'` (today's rule, unchanged).
2. In `'board'` mode, return true for any item owned by a member of the viewer's organization. Add a helper `redactPrivateMachine(machine)` returning `{machineId, label: 'Private machine', private: true, runningCount}` for another member's private machine.
3. Update every caller (`grep -rn "canSee(" apps/api/src`) to pass `'fleet'` explicitly. Don't switch any caller to `'board'`; a later step does that.
4. Queue: in `apps/api/src/modules/execution-requests/`, make the list endpoint return only requests whose owner is the viewer. Check `eight76 queue` (`grep -rn "queue" cli/src/daemon/*command*.ts`) uses that endpoint and shows nothing else.
5. Fleet status: make the endpoint behind `eight76 fleet status` and the Fleet page return only the viewer's machines and accounts (fleet mode).
6. Tests next to each file: `canSee` in both modes (own item, another member's item, another organization's item, private machine); queue list with two owners returns only the viewer's; fleet status with two owners.
7. Run those tests with `pnpm vitest run <files>` and `pnpm -C apps/api typecheck` (or the package's typecheck script).

## Report
Write `plans/keepalive-and-organization-views/reports/04a-board-access-modes-and-own-queue.md`: files changed, test commands with results, anything you couldn't finish. If your quota runs out, write what you have done so far first.
