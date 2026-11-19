# Phase 2 verification: run finalize, fix pass 1

Verdict: **fix needed**. Of F01-F14, 11 are fixed and F02, F05 and F07 are partly fixed (F04 is fixed but matches nothing in practice, see N05). Six new findings (N01-N06) remain; none is a blocker. Fix N01, N02 and N06 before merge. N03-N05 can follow.

Method: read `cli/src/run-finalize.ts` (1761 lines), `apps/api/src/modules/delivery/delivery.run-finalize.ts` (692), `delivery.plan-import.ts`, `plan-documents.repository.ts`, `plan-phases.service.ts` and `cli/src/daemon/cleanup.ts`. Source was not modified, so I could not run mutation tests. "Fails without the fix" below is by reading the assertions against the removed code.

## Per-finding table

| # | Verdict | Evidence | Test would fail without the fix? |
|---|---|---|---|
| F01 | Fixed | `cli/src/run-finalize.ts:925-933` fails closed when `getExecution` has no data. `:934-945` checks run and non-null parent. `:962-968` returns `not-owned` when the daemon has no process. `:992-997` returns `failed` on `cancelled:false`. `getExecution` is required (`:90`). | Yes: test `F01` (`run-finalize.test.ts:892`) drives each branch through an injected daemon client. |
| F02 | Partly fixed | `:1079-1096` and `:1216-1236` exclude self and ancestors. The exclusion depends only on `PROJECTS_EXECUTION_ID` (`:1126-1130`). If it is unset, nothing is excluded. If `getExecution` errors in the ancestor walk (`:1089`), the walk stops silently, so ancestors stay cancel candidates. See N03. | Yes for the covered case (`:1031`). The unset-env case is not tested. |
| F03 | Fixed | `delivery.run-finalize.ts:373-376` is the only place `prStateFromReconcile` is set. `:548-553` requires it. `:325-327` requires `runId === run.id`. The links detail names the source (`:422-424`). | Yes: stored `merged` with no repo, `runId:null`, and reconcile `open` are separate tests (`delivery.run-finalize.test.ts:475-605`). |
| F04 | Fixed for the stated threat | `isOwnedRunTempPath` (`:237-268`) requires a direct child, the `eight76-` prefix and an exact id token. `safeTempEntry` (`:286-397`) does lstat, uid, type, parent realpath, and unlink-only for outside symlinks. It runs at listing (`:907`) and at removal (`:1466`). Caveat: no launcher in `cli/src` embeds a run or execution id in its temp name (`eight76-deploy-`, `-prepare-at-`, `-pack-` use a random mkdtemp suffix), so the step matches nothing in practice. See N05. | Yes: `:351` and `:1112` use a real tmpRoot with a symlink, an unrelated entry and a longer-id entry. |
| F05 | Partly fixed | `:1212-1214` sets `childrenUnsettled`, which guards worktrees (`:1345`), temp (`:1441`) and plan-folder (`:1535`). It is true only when the `children` step is `failed`. A `not-owned` outcome sets `remaining` but not `failedIds` (`:1296-1300`), and `nonOwnedIds` give `skipped` (`:1238-1243`). Both still allow temp deletion. See N01. | Yes for timeout (`:1168`). Not tested for `not-owned`. |
| F06 | Fixed | `:1117-1124` resolves `repoRoot` via `git rev-parse --show-toplevel`. Each destructive call is in try/catch (`:1266-1290`, `:1326-1343`, `:1379-1386`, `:1422-1437`, `:1475-1489`, `:1558-1592`, `:1622-1636`). The receipt call is guarded (`:1680-1712`). | Yes: tests `:1236` and `:1289`. |
| F07 | Partly fixed | `:831-879` reuses `worktreeFacts` and `classifyWorktree`, and `:1368` removes only `removable`. It drops the daemon's origin rule: `cleanup.ts:990` removes only `origin === 'daemon'` and proposes the rest. Here any `removable` worktree that contains a Run entry's cwd is removed. See N02. | Yes for local-only commits (`unknown`). No test for a non-owned worktree. |
| F08 | Fixed | `:845-847` sorts matching records by path length. | Yes: nested-worktree test (`:610-637`). Without the sort, the main record is found first and the worktree is skipped. |
| F09 | Fixed | `:1260-1264` adds `execution:<id>` for unregistered children. | Yes (`:1085`). |
| F10 | Fixed | `delivery.plan-import.ts:310-343` runs the sourceRef, plan and completed-run lookups before any plan or document write. | Yes (`delivery.plan-import.test.ts:1492`) if it asserts `plansService.update` and document writes are not called. I did not trace the mocks. |
| F11 | Fixed | `delivery.repository.ts` `findRunByPlan` returns `active ?? completed ?? null`. | Yes (`delivery.find-run-by-plan.test.ts`). |
| F12 | Fixed | `delivery.plan-import.ts:538-561` and `:572-595` call `updateRun` with `expectedCurrentRevisionId` for non-terminal Runs. A Run that pins a different plan is excluded at `:547-548`. | Yes (`delivery.plan-import.test.ts:1524`). |
| F13 | Fixed | Real-behaviour tests exist for the daemon cancel, tmpRoot symlinks, nested and shared worktrees, and PR state sources. | n/a |
| F14 | Fixed, with a race | `plan-documents.repository.ts:27-33` checks inside the transaction. `plan-phases.service.ts:128-134` `assertPlanMutable` guards create, update, set-issues and notes. The phases check is a read-then-write outside a transaction. See N04. | Yes (`plan-documents.repository.test.ts:75`, `plan-phases.service.test.ts:281`). |

## New findings

### N01 medium: `not-owned` or externally launched children do not stop temp or plan-folder deletion
`cli/src/run-finalize.ts:1212-1214, 1238-1243, 1296-1300`.
- `childrenUnsettled` looks only for a `failed` children step.
- A child that is `not-owned` (no daemon process, or `!proc.managed`) is added to `remaining`, but `failedIds` stays empty. The step is `done`.
- `nonOwnedOpenChildExecutionIds` give a `skipped` step. Neither case is unsettled.
- An unmanaged local child that is still running can lose its `/tmp` exports. Its worktree is protected only by the `attached` check.

Fix:
1. Declare `let childrenUnsettled = false` outside the loop.
2. Set it to `true` when any of these holds:
   - the `children` step is `failed`;
   - `outcome.status === 'not-owned'`;
   - `nonOwnedIds.length > 0`;
   - `unregisteredIds.length > 0`.
3. Compute it before each item, not from `clientSteps`.
4. Add a test where `cancelAndWaitChild` returns `not-owned`: temp stays on disk.

### N02 medium: any `removable` worktree that contains a Run session cwd is removed, regardless of who created it
`cli/src/run-finalize.ts:795-799, 858-864, 1368-1382`.
- Ownership is "a journal entry of this Run has its cwd inside the worktree".
- A worker started in the user's own clean, pushed worktree, or in one made by T3 or Claude Code, makes that worktree `removable`.
- `cleanup.ts:990` keeps these (origin `claude-code`, `t3`, `other`) and only proposes them.

Fix: set `RunFinalizeWorktreeInfo.origin` from `facts.origin`, and in the removal branch (`:1368`) also require `wt.origin === 'daemon'`. Everything else goes to `kept` and `remaining`. Add a test with an unowned clean pushed worktree: it stays.

### N03 low: self and ancestor exclusion fails open
`cli/src/run-finalize.ts:1089-1091, 1126-1130`.
- `getExecution` errors end the ancestor walk silently, leaving the ancestor in the cancel set.
- An unset `PROJECTS_EXECUTION_ID` means no exclusion.

Fix:
1. If a `getExecution` call in `collectSelfAndAncestors` returns no data, and the previous id was not root, return a result with `incomplete: true`.
2. When incomplete, skip all cancellation: mark the children step `failed` with detail `could not resolve own ancestry`.
3. Add a test where `getExecution` rejects for the self id.

### N04 low: plan mutability checks are read-then-write
`plan-phases.service.ts:128-134` and its callers read the status, then write in a separate statement. A Run completing between the two lets one write through. The document path is correct because it checks inside the transaction.

Fix: move the `hasCompletedRunForPlan` and plan-status check into the repository write functions, inside the same `$transaction` as the write. Do this only if the window matters in practice.

### N05 low: temp cleanup matches nothing the launchers create
`cli/src/run-finalize.ts:230-268` versus the `mkdtemp` calls in `cli/src` (`eight76-deploy-`, `eight76-prepare-at-`, `eight76-pack-`).
- None embeds a run or execution id.
- The safe behaviour is "delete nothing", so this is not a safety bug.
- The step reports `done`, "No registered temp paths found", which suggests cleanup happened.

Fix: either have run-scoped launchers write `eight76-<kind>-<runId>-<random>`, or register their temp paths in the daemon journal and read them from there. Until then, reword the step detail to say temp cleanup applies only to run-named entries.

## Other deletion paths checked

| Concern | Result |
|---|---|
| Path traversal, plan folder | `validatePlanFolderPath` (`:403-488`) rejects `..`, absolute paths outside `<repoRoot>/plans/<slug>`, and nested paths. It also checks the realpath. |
| Path traversal and prefix, temp | A direct child of tmpRoot, exact token (ids contain no `-`; `generateId` strips dashes), `eight76-` prefix. A `/tmp/eight76-x-<id>` symlink to elsewhere is only unlinked. |
| Symlinked plan folder | A slug symlink to a sibling slug passes the realpath check (`:468-474`). `rm` removes the link only. No data loss. |
| Another Run's worktree or temp | `sharedWithOtherRun` is checked (`:866-868`). Another Run's ids are not in the token set. |
| Dirty or unpushed worktree | `classifyWorktree` returns `dirty` or `unknown`. `git worktree remove` runs without `--force` (`:890`). |
| Child cancel of another Run | Fails closed (F01). The Run id is compared to the server's execution. |
| Stale PR state | Fixed (F03). Stored state never deletes unless `--remove-plan-folder` is passed. |
| Earlier-step failure | Plan-folder deletion is blocked on `plan-import` or `decisions` failure (`:1510-1514`). A `links` or `docs-check` failure blocks nothing (`delivery.run-finalize.ts:542-553`; `clientWork` is always emitted). With `--remove-plan-folder`, this deletes the folder with docs unresolved. That is acceptable only if the plan is recorded, which `plan-import` guarantees. Worktrees and temp are never blocked by a server step failure. Treat as a decision for the owner, not a defect. |
| Plan from another Run (new, see N06) | See below. |

### N06 medium: `plan-import` does not check the imported plan belongs to this Run
`delivery.run-finalize.ts:75-136`, `:542-553` and `cli/src/run-finalize.ts:1604-1614`.
- With `--plan <folder>`, the server imports whatever folder the client sends.
- `effectivePlanId` is taken from the import (`:117`) even when `run.planId` is set and differs.
- The step is `done`, so `importedThisRun` (`cli/src/run-finalize.ts:1604-1606`) lets the folder be removed even with no manifest or `plan.md` naming the Run.
- `importPlanningFolder` can also adopt a revision on a different active Run found by sourceRef (`delivery.plan-import.ts:538-561`).

Fix:
1. In `finalizeRun` after the import, if `run.planId && importRes.data.planId && importRes.data.planId !== run.planId`, push `plan-import` as `failed` with detail `plan folder belongs to plan <id>, not the Run's plan`.
2. In `delivery.plan-import.ts`, accept an optional `expectRunId` and return an error when `existingRunBySourceRef` has a different id.
3. Add a test with a Run that pins plan A and a folder that resolves to plan B: step `failed`, `shouldRemove` false.

## Test runs

See the section below.

Run by me, all exit 0:
- `pnpm --filter @876/agent-runtime exec vitest run src/run-finalize.test.ts src/cli.test.ts`: 2 files, 32/32 passed.
- `pnpm exec vitest run` in `apps/api` on `delivery.plan-import`, `delivery.run-finalize`, `delivery.find-run-by-plan`, `plans.immutability`, `plan-documents.repository` and `plan-phases.service` tests: 6 files, 76 passed, 1 skipped (live-DB, guarded by `PROJECTS_PLANS_DB_TESTS`).

Not run: typecheck, live-DB tests, mutation runs (source is read-only for this pass).
