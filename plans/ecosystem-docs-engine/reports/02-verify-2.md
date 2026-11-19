# Phase 2 verification, pass 2

Verdict: **fix needed** (one small fix, V01). Everything else is accepted. No source was modified, so "fails without the fix" is judged by reading the assertions against the removed code.

Tests run, all exit 0:
- `@876/agent-runtime` `src/run-finalize.test.ts`: 23/23 passed.
- `@876/projects-api` `delivery.run-finalize.test.ts` + `delivery.plan-import.test.ts`: 2 files, 52/52 passed.

## Table

| # | Verdict | Evidence | Test fails without the fix? |
|---|---|---|---|
| F02 | Fixed | `cli/src/run-finalize.ts:1103-1128` `collectSelfAndAncestors` returns `incomplete` on error, missing data, cycle or depth cap. `:1252-1269` refuses the whole step when `PROJECTS_EXECUTION_ID` is unset. `:1271-1290` refuses when ancestry is incomplete. | Yes: `run-finalize.test.ts:1371` (unset env) and `:1463` (getExecution rejects). |
| F05 | Fixed | `childrenUnsettled` is declared before the loop (`:1226`). It starts true if no children work was sent and the server step is not `done`. It is also set on a wrong-run item. Worktrees (`:1440`), temp (`:1541`) and plan-folder (`:1630`) all skip while it is true. | Yes: `:1209` (timeout) and `:1602` (not-owned, external, unknown). |
| F07 | Partly fixed | Removal now requires `classification === 'removable' && origin === 'daemon' && !sharedWithOtherRun` (`:1464-1470`). But `origin` is wrong for a managed worker's cwd. See V01. | Yes for user, Claude Code and T3 worktrees (`:1772`). Not for a managed worker cwd. |
| N01 | Fixed | `not-owned` (`:1377`), failed or timed-out (`:1384`), `nonOwnedIds` and `unregisteredIds` (`:1312`) all set `childrenUnsettled`. The step reports `skipped`, not `done`, when only not-owned children remain (`:1401`). | Yes: `:1602`. |
| N02 | Partly fixed | Same as F07: the origin check exists, and the origin input is too broad. See V01. | Yes for the covered origins. |
| N03 | Fixed | `incomplete` fails the step as "could not resolve own ancestry" and `childrenUnsettled` blocks the destructive steps. | Yes: `:1371` and `:1463`. |
| N04 | Fixed | The completed-plan and completed-Run checks run on `tx` in the same `$transaction` as each write (`plan-phases.repository.ts:67-221`). The service maps `completed-run` to `plan/completed`. | Yes: `plan-phases.repository.test.ts:76` asserts the check and zero writes. `plan-phases.service.test.ts:286` covers the race. |
| N05 | Fixed | `cli/src/run-temp.ts` builds `eight76-<kind>-<id>-`. It is wired into the `mkdtemp` sites in `deploy.ts`, `release.ts` and `changesets.ts`. `isOwnedRunTempPath` (`:238-278`) requires kind, exact id and a trailing `-<suffix>`. The empty-step detail is reworded. | Yes: `:313` and `:1924`. |
| N06 | Fixed | `delivery.plan-import.ts:330-377` refuses before any write when the Run found by sourceRef or plan differs from `expectRunId`, or the plan differs from `expectPlanId`. `finalizeRun` passes both and fails `plan-import` with `shouldRemove: false`. | Yes: `delivery.run-finalize.test.ts:607` and `delivery.plan-import.test.ts:1633`. |

## New findings

### V01 medium: any managed worker cwd makes its worktree `origin: daemon`
`cli/src/run-finalize.ts:818-821`.
```
const ownedPaths = new Set(ownedRecords.map((entry) => entry.path))
for (const entry of runEntries) {
  if (entry.managed && entry.cwd) ownedPaths.add(entry.cwd)
}
```
`worktreeFacts` sets `origin = 'daemon'` when `owned.has(record.path)` (`cleanup.ts:554`). The loop above adds the cwd of every managed entry of this Run. A worker the daemon launches inside the user's own clean, pushed worktree (or a T3 or Claude Code one) has `entry.managed` set. It is then classed `daemon` and `removable`, so finalize removes it. This is the N02 hole, left open for managed workers. The N02 test passes because its user, Claude Code and T3 worktrees are not managed-entry cwds (I did not see a managed entry in that fixture).

Fix: delete the `for (const entry of runEntries) ...` loop at `:819-821`. Keep only `owned-worktrees.json` records, which the daemon writes when it creates a worktree. If a Run's worktree is missing from that file, it is kept and listed in `remaining`. Add a test: a managed entry with cwd in a clean pushed `other` worktree must stay.

## Last pass: deletes or cancels something not registered to this exact Run

| Path | Result |
|---|---|
| Cancel child | Only ids in `item.allExecutionIds` (`:1331`). The daemon cancel verifies run and parent through `getExecution` and fails closed. Unregistered ids go to `remaining`. Self and ancestors are excluded or the step is refused. |
| Worktree | Needs `wt.runId === parsed.runId`, a git record under the Run's journal entry cwd, `removable`, not shared with another Run's entry, and no `--force`. **Gap: V01** (origin). |
| Temp | Direct child of tmpRoot, `eight76-<kind>-<this run or execution id>-`, uid, lstat and parent realpath checks at list and delete. Outside-pointing symlinks are only unlinked. Blocked while children are unsettled. |
| Plan folder | `validatePlanFolderPath`, then ownership by manifest or `plan.md` naming this Run, or an import this Run did. The import is now refused when the folder resolves to another Run or plan (N06). Blocked while children are unsettled, and on `plan-import` or `decisions` failure. |
| Clients that skip `children` work | If the server sends no `children` item and its step is not `done`, `childrenUnsettled` starts true. |

Dry run does not set `childrenUnsettled` when only registered candidates exist, so the worktree and temp previews can list items that a real run would keep. This is cosmetic.

Not run: typecheck, live-DB tests, mutation runs.
