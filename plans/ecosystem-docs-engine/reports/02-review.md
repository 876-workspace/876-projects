# Phase 2 review: run finalize

Verdict: **fix needed**. No blocker was found. Seven majors affect safety or correctness of deletion, and the remaining findings are minor.

Verified by running them (all pass):
- `cli/src/run-finalize.test.ts`: 10/10 pass.
- API `delivery.run-finalize`, `delivery.plan-import` and `plans.immutability` tests: 50/50 pass.

Verified as correct:
- The 9 steps exist, in order, in both `STEP_ORDER` and the server `steps` list.
- The receipt is upserted by unique `run_id`, so a rerun updates the same row.
- The `plan/completed` code and exact message match the Brief.
- `plan.import` passes `planRevisionId`.
- `plan.import` attaches to an active planless Run via `updateRun`.
- `dryRun` skips commit, link, reconcile, noImpact and receipt writes on the server.
- The CLI performs no deletion in `--dry-run`.

Not reviewed: MCP and resource-registry wiring (outside the scope paths).

## Findings

### F01 major: children cancel fails open, and misreports a child that runs elsewhere as exited
`cli/src/run-finalize.ts:775-835` (`cancelAndWaitChildOnDaemon`).
- **Fails open.** If `api.getExecution` is absent, errors or returns no `data`, the ownership and terminal check (lines 775-790) is skipped and the code goes on to `daemon.call('cancel')`. The Run-membership check is then not enforced.
- **Misreports.** If the daemon has no process for the id (`proc` is undefined) and `cancel` returns `cancelled:false`, line 828-829 returns `already-exited`. The server said the child is still open, so this is a false "done" for a child running on another machine.

Fix, in `cancelAndWaitChildOnDaemon`:
1. After the `getExecution` call, if `execRes?.data` is missing, return `{status:'failed', detail:'could not verify execution belongs to run'}`. Make `api.getExecution` required in `RunFinalizeApi`.
2. Also require `execRes.data.parentExecutionId !== null`.
3. If `!proc`, return `{status:'not-owned', detail:'not running under this machine's daemon; stop where it runs'}` before calling `cancel`. The caller then adds it to `remaining`.
4. Delete the `if (!proc || ...) return already-exited` branch at 828-829. Keep `already-exited` only when `proc.phase === 'finalized'` or the server status is terminal.

### F02 major: finalize can cancel its own session
- `delivery.run-finalize.ts:511-512` marks every non-terminal execution with a parent as an "open child".
- The orchestrator or worker that runs `eight76 run finalize` is itself such an execution when it is a child. `PROJECTS_EXECUTION_ID` is set in its env (see `cli/src/integration/hook-run.ts:576`).
- Nothing excludes it, so finalize can cancel the process running it, before the receipt is written.

Fix:
1. In `cli/src/run-finalize.ts`, in the `children` branch (lines 1023-1026), add `const self = process.env.PROJECTS_EXECUTION_ID` (inject it as a `selfExecutionId` dep for tests).
2. Drop `self` from `candidates`, and drop any id that is an ancestor of `self`. The ancestors can come from `getExecution().parentExecutionId` walking up.
3. Add `execution:${self}` to neither `remaining` nor cancel.
4. Add a test where `openChildExecutionIds` contains the self id: `cancelAndWaitChild` must not be called with it.

### F03 major: plan-folder deletion can rest on a stored PR state, not on `code.reconcile`
`delivery.run-finalize.ts:318-336, 360, 374-384, 396-403, 545-549`.
- `prState` is taken from `existingRunPr.state`, the `prLink.state` fallback and `linkRes.data.state` before any reconcile.
- It is also taken from `getStoredPullRequest` when reconcile errors.
- `shouldRemovePlanFolder` then tests `prState === 'merged'`. If no repo or PR number resolves, reconcile never runs, yet a stored `merged` deletes the folder.
- The `prLink` fallback also accepts `link.runId === null`, which is a PR not registered to this Run.

Fix:
1. Add `let prStateFromReconcile = false`. Set it to true only in the branch at line 374-375 (`!reconciled.error && reconciled.data`).
2. Set `shouldRemovePlanFolder = planFolder && planSafelyRecorded && ((prState==='merged' && prStateFromReconcile) || input.removePlanFolder===true)`.
3. Report the source in the links step detail (`PR state: merged (reconciled)`, or `(stored, not reconciled)`).
4. In the `prLink` find at line 324-328, require `link.runId === run.id` only.
5. Add tests:
   - Stored link state `merged` with no repo: `shouldRemove` is false.
   - Reconcile returns `merged`: `shouldRemove` is true.
   - Reconcile returns `open`: `shouldRemove` is false. The existing test named "open or not connected" only covers not-connected, so cover `open` for real.

### F04 major: temp deletion matches any `/tmp` name containing the id, with no registration, owner or type check
`cli/src/run-finalize.ts:228-250, 751-766, 1182-1215`.
- The "registered temp set" is every top-level `/tmp` entry whose name contains the run or execution id token.
- Entries are not `lstat`ed. They are not checked against `process.getuid()`, and not checked against a type (dir or file).
- They are removed with `rm -rf`, so another user's, or a non-launcher, entry such as `/tmp/notes-imprun_x.txt` is deleted.
- The `isOwnedRunTempPath` filter is purely lexical. It does not resolve symlinks in a parent path, which matters for injected `listRunTempPaths` results.

Fix:
1. Add `safeTempEntry(candidate, tmpRoot)`: `lstat` the path. Reject if `stat.uid !== process.getuid()`.
2. Reject if the entry is a symlink whose resolved target (`realpath`) is outside `realpath(tmpRoot)`. In that case only `fs.unlink` the link, never `rm -r`.
3. For any non-symlink, require `path.dirname(realpath(candidate)) === realpath(tmpRoot)`.
4. Call `safeTempEntry` in both `listRunTempPathsFromHost` and the removal loop (line 1203-1215). Skip failures into `remaining`.
5. Restrict names to the launcher export naming. Check what the launcher writes (grep `mkdtemp` and `eight76-` in `cli/src`) and require that prefix, for example `eight76-<...>-<id>`.
6. Tests, using a temp dir as `tmpRoot`:
   - A symlink `tmpRoot/x-<runId>` pointing outside: the target survives and the link is unlinked.
   - An unrelated entry `tmpRoot/other-<otherRun>` survives.
   - An entry containing the run id as a substring of a longer id survives.

### F05 major: temp (and plan-folder) cleanup runs after a failed or timed-out children step
`cli/src/run-finalize.ts:1103-1229`.
- If `children` ended `failed` or `timed-out`, the child is still running and may use its `/tmp` exports.
- Worktrees are protected by `attached`. Temp has no such guard.

Fix:
1. Track `childrenUnsettled = clientSteps.some(s => s.name==='children' && s.status==='failed')`.
2. In the `temp` branch, when `childrenUnsettled`, push `{name:'temp', status:'skipped', detail:'Kept: child executions still running.'}` and add the candidate paths to `remaining`. Do the same for `worktrees` as a belt-and-braces measure.
3. Add a test with `cancelAndWaitChild` returning `timed-out`: temp stays on disk.

### F06 major: wrong repo root, and an unguarded throw stops the receipt
- **Repo root.** `cli/src/run-finalize.ts:936-941, 1267` use `process.cwd()` as the repo root.
  - Run from a subdirectory or another worktree, `plans/` resolves wrongly.
  - Plan discovery silently finds nothing.
  - `validatePlanFolderPath` then sees no folder, and the step reports "already removed: done" (line 1302-1307), which is a false success.
- **Unguarded throw.** `rm` at line 1331 and `removeWorktree` / `removePlanFolder` (lines 1145 and 1276) are awaited without try/catch. Any thrown error (EACCES, EBUSY) aborts before `upsertCleanupReceipt`, so no receipt is written and the rerun sees nothing.

Fix:
1. At the start of `runFinalizeCommand`, compute `repoRoot = (await runGit(cwd, ['rev-parse','--show-toplevel'])).stdout.trim() || cwd`. Use it in place of `cwd` for the resolve, validate and plan-folder `rm` calls.
2. Wrap each destructive call (`rm`, `removeWorktree`, `removePlanFolder`, `cancelAndWaitChild`) in try/catch. On a throw, record the step as `failed` with the error message and add the resource to `remaining`.
3. Add a test where `removeWorktree` throws: the receipt is still posted and the step is `failed`.

### F07 major: worktree safety is reimplemented instead of reusing `cli/src/daemon/cleanup.ts`
`cli/src/run-finalize.ts:629-739` reimplements the facts and rules that already exist in `cleanup.ts`:
- `worktreeFacts` / `classifyWorktree` (lines 454-600), including the `.projects-source` pin check.
- `OwnedWorktrees` (line 624).
- `liveCwds`.
- The remove at line 999 in `runCleanup`.

The copy drifts from the daemon rules. For example it only checks `git branch -r --contains` and does not use `integrationBases`. The Brief says to reuse them.

Fix: in `listRunWorktreesFromHost`, call `worktreeFacts(...)` and `classifyWorktree(...)` for each registered record. Treat only class `removable` as removable, and map `dirty`, `attached` and `unknown` to `remaining`.

Delete the hand-written clean, HEAD-on-remote, pinned and attached logic. Keep only the run-ownership filter, which is Run-specific. The existing real-git test (line 367) must still pass. Add a case for a worktree whose HEAD is only on a local branch: it stays in `remaining`.

### F08 minor: nested worktree resolves to the main record
`cli/src/run-finalize.ts:689`: `records.find(r => inside(entry.cwd, r.path))` returns the first record containing the cwd. When worktrees live under the main checkout (`<repo>/.worktrees/x`), the main record matches first and the worktree is skipped. That fails safe but never cleans it.

Fix: choose the record with the longest `path` among the matches (`records.filter(...).sort((a,b)=>b.path.length-a.path.length)[0]`).

### F09 minor: unregistered children are not recorded in `remaining`
`cli/src/run-finalize.ts:1052-1055`: children that are refused (not in `allExecutionIds`) set `failedIds` to `unregistered-child` but are not added to `remaining`. Fix: for each id in `item.openChildExecutionIds` not in `allowedSet`, call `addRemaining('execution:'+id)`.

### F10 minor: `plan/completed` is raised after plan writes
`delivery.plan-import.ts:~494-500`: `existingRun?.status === 'completed'` is checked in Step 5, after plan body and documents were already written in steps 1-4. Only the `findCompletedRunForPlan` check at ~line 357 runs early. When the completed Run is found by `runSourceRef`, the plan is already mutated.

Fix: before the plan write, look up the run by `runSourceRef` (`repository.retrieveProjectRunBySourceRef`) and `findRunByPlan`. Return `plan/completed` early if either is completed. Add a test where only the sourceRef match is completed: `plansService.update` and the document writes must not be called.

### F11 minor: `findRunByPlan` can return a failed or canceled Run
`delivery.repository.ts` (`findRunByPlan`): returns `active ?? rows[0]`. `rows[0]` can be a failed or canceled Run, which `plan.import` then reuses as `existingRun` (`runId = existingRun.id`) instead of creating or attaching a live one.

Fix: return `active ?? rows.find(r => r.status === 'completed') ?? null`. Callers need only active and completed.

### F12 minor: `plan.import` on an existing pinned Run does not re-pin the new revision
`delivery.plan-import.ts` (existingRun and `existingPinnedRun` branches): the new `planRevisionId` is computed but the Run keeps the old pin on re-import. If the pin is meant to follow the latest revision, call `updateRun` with `planRevisionId` when `run.planRevisionId !== planRevisionId`. If pins are meant to be immutable, add a comment saying so. Decide against the domain model (`docs/projects/domain-model.md`).

### F13 minor: tests that do not exercise real behaviour
`cli/src/run-finalize.test.ts`:
- Children cancel is only tested through the injected `cancelAndWaitChild` stub (line 560). `cancelAndWaitChildOnDaemon` has no test, so the fail-open path in F01 is uncovered. Add tests with a fake daemon socket (or an injected `createDaemonClient`) for: execution of another Run returns `not-owned`; unknown process returns `not-owned`; `getExecution` failure returns `failed`.
- Temp deletion is only tested with `isOwnedRunTempPath` as a pure function. There is no test that deletes real files in a temp dir. See F04.
- No test for a worktree nested under the main checkout, or for a worktree shared with another Run.

`delivery.run-finalize.test.ts`: the `reconcile` mock is the only source of PR state in tests, so F03 is invisible.

### F14 minor: plan documents and phases are not covered by the immutability check
`plan.update` and `writeIssuePlan` are guarded. I did not find a guard on plan document or phase writes (`plans/plan-phases.service.ts`, `plans.service` document update). Fix: add `plan/completed` checks via the same `completed Run or completed plan` query in the document and phase write paths, with a test each. If those paths are already guarded elsewhere, add a test proving it.
