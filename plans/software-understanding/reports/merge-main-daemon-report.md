# Merge Main's Daemon Fixes into `feature/software-understanding` — Execution Report

## Outcome

**Partial (blocked on unmerged git ancestry for PR #179).**

All 12 restored files have been cleanly reconciled against `38668ae460..1bb28920` (PRs **#175**, **#176**, and **#178**) — preserving every `feature/software-understanding` daemon feature alongside every fix from PRs #175, #176, and #178. The TypeScript error at `mcp/src/delegate-tools.ts:100` is resolved, all three packages (`sdk`, `cli`, `mcp`) typecheck with 0 errors, and every required test suite (including two consecutive full runs of `@876/agent-runtime` `src/daemon`) passes cleanly.

**Blocker for PR #179 (`b8b1fcb0`, "quota never refuses a launch"):** Merge commit `4592abb0` on `feature/software-understanding` merged **`1bb28920`** (PR #178), **not** `b8b1fcb0` (PR #179). `git merge-base HEAD origin/main` is `1bb28920`. PR #179 touches **60 files** across `apps/api/` (4), `cli/` (35), `mcp/` (11), `sdk/` (7), and `src/features/fleet/` (3) — **49 of which are outside the 12-file scope and absent from `HEAD`**. Because the branch does not contain PR #179's shared SDK/CLI/MCP/API contracts, applying PR #179 only to the 12 files cannot compile, while hand-porting all 60 files without `git merge origin/main` would exceed scope and leave `b8b1fcb0` unmerged in git history. Per instructions, we stopped before PR #179, left the working tree green for `4592abb0` (`38668ae460..1bb28920`), and documented the exact merge handoff below.

---

## Work performed

1. Verified active 876 session (`agex_a114cd01430145828dbfebe4a0852f8b`) and inspected git history (`38668ae460`, `b9a8ed0b`, `1bb28920`, `4592abb0`, `317ea779`, and `origin/main` = `b8b1fcb0`).
2. Identified the ancestry mismatch: `4592abb0` has parents `b9a8ed0b` and `1bb28920` (PR #178), while PR #179 (`b8b1fcb0`) landed on `origin/main` after `1bb28920` and was fetched after `4592abb0`.
3. Reconciled all 12 files restored to `b9a8ed0b` by porting every change from `38668ae460..1bb28920` (PRs #175, #176, #178) onto `feature/software-understanding`'s version while preserving all branch features.
4. Updated 1 branch-only test in `cli/src/daemon/usage-agy-buckets.test.ts` whose assertion tested pre-#175 refusal behavior explicitly replaced by PR #175.
5. Ran sequential typechecks (`sdk`, `cli`, `mcp`), all required vitest suites (including `cli` `src/daemon` twice), and `grep -rn "no-quota" cli/src mcp/src`.

---

## Changes (per-file breakdown)

`git diff --stat` vs staged `b9a8ed0b`: 13 files changed, 2445 insertions(+), 473 deletions(-), plus this report file.

| File | Kept from `feature/software-understanding` (`b9a8ed0b`) | Applied from `main` (`38668ae460..1bb28920`: PRs #175, #176, #178) | Conflicts & Decisions |
| --- | --- | --- | --- |
| `sdk/src/agent-daemon/format.ts` | `PendingQuestion`, `ChildStatus` (`executionId: string`, `taskId: string \| null`, `pendingQuestions`), `answerAccessRequestCommand`, task/question rendering in `formatChildLines`, `formatHeadroom`. | PR #176: `'running (unobserved)'` in `RUNNING` set; `childStatusOf` maps `rawStatus === 'running' && session.runtime?.metadata?.unobserved === true` to `'running (unobserved)'`. | Preserving branch's `ChildStatus` (`executionId` + `taskId: string \| null`) automatically fixed the `mcp/src/delegate-tools.ts:100` TS error (`null` into `string`) without altering `mcp/src/delegate-tools.ts`. |
| `cli/src/daemon/state.ts` | `'dependency-failed'` in `ExitCause`. | PR #176: `StoppedLeftoverProcess` type, `ExitRecord.leftoverProcessesStopped`, `Entry.observerRefused` / `observerRefusedReason`, `'observer.refused'` and `'observer.registered'` in `JOURNAL_EVENT_TYPES`. | Additive union/interface merge; no behavioral conflict. |
| `cli/src/daemon/classify.ts` | `ExitFacts.worked`, `'dependency-failed'` exit cause, lost-check for unobserved managed exits without report/worked. | PR #176: `ExitFacts.observerRefused`, `ExitFacts.diedDuringStartup`, and unobserved-exit startup classification. | Combined `startupFailed` predicate: `facts.managed && !facts.connected && !facts.worked && (neverStarted \|\| !facts.observerRefused \|\| (failedExit && facts.diedDuringStartup === true))` so both `worked` (branch) and `observerRefused`/`diedDuringStartup` (#176) are honored. |
| `cli/src/daemon/usage-ledger.ts` | `isLiveReading`, `isEstimate`, live readings outranking older estimates in `bucketStatus`. | PR #175: `superseded` filter in `statusOf` so a newer `available` reading of the same `windowKind` supersedes an older `exhausted` reading. | Kept both live-vs-estimate precedence and newer-available superseding. |
| `cli/src/daemon/usage-preflight.ts` | Branch's `resolveProfileAccount` / bucket mapping integration. | PR #175 & #178: `UsageCandidate.accountLabel`, `UsageStepDeps.freshRefusals`, `chooseLine` using `accountLabel`, `evaluate` checking `freshRefusals` first, immediate refusal only on `auth` suspension (unless `recoverAuth` succeeds), treating recorded exhaustions/quota suspensions as hints to live-read/probe and launching unverified on trust when nothing answers, tier-based candidate ordering (`0` known-available, `1` unknown, `2` recorded-exhausted, `3` fresh-refused/auth-suspended) with `passedOver` accounting. | PR #175's general recorded-exhaustion live-check & launch-on-trust superseded the branch's narrower `quotaGuess` live-check (which still refused on estimate when live-read failed). PR #179's full removal of `no-quota` refusal is blocked on merging `b8b1fcb0`. |
| `cli/src/daemon/commands.ts` | `workerScopes: true`, default `maxWorkers` cap, `formatHeadroom` in `status`, `terminalLine`, `WaitDeps`, `--any` baseline API terminal + daemonCheck + backoff, `executionId`/`taskId: null` in `childrenOf`. | PR #176: `running (unobserved)` rendering in `commandDaemon('status')` and `childrenOf`. | Combined branch `ChildStatus` fields (`executionId`, `taskId`) with #176's `unobserved` status mapping. |
| `cli/src/daemon/run-command.ts` | `--worktree`, `prepareIsolatedWorktree`, `checkLocalProfileBeforeLaunch`, `checkProfileMcpTools`, `includeBriefBody`, `apiBaseUrl`/`hasCustomHome`/`PROJECTS_ORGANIZATION_ID`/`PROJECTS_API_URL`/`PROJECTS_DAEMON_DIR`, `started.warnings`. | PR #175, #176, #178: `catalogHarnessKey`, re-exported `TRUSTED_ACCESS_FLAGS` from `../harnesses/command.js`, `readProjectManifest`, `resolveRunTitle`, `--title` flag in `RUN_USAGE`/`RunArgs`/`VALUE_FLAGS`/`parseRunArgs`, `harness: catalogHarnessKey(target.harness)` in `runAttached`, `createParentOrchestratorExecution`, and auto-creating a parent orchestrator session in `commandRun`. | Clean merge; kept all branch worktree/preflight/env forwarding alongside #175 `--title` and #178 parent auto-creation. |
| `cli/src/daemon/delegations.ts` | `daemonPaths`, `nonInteractiveGitEnv`, `prepareIsolatedWorktree`, `DelegationApi.baseUrl`, `includeBriefBody`/inline Brief body, `worktree`, reading `--after` from `delegations.list`, `skipWorkspaceInstallCheck`, `useIsolatedWorktree`, `PROJECTS_ORGANIZATION_ID`/`PROJECTS_API_URL`/`PROJECTS_DAEMON_DIR`, `cwd`/`queuedReason` return. | PR #175, #176, #178: `headlessAccessFor` (raising headless Claude/Codex standard access to trusted with log), todo-tool and 876-refusal resilience instructions in `buildWorkerPreamble`, per-engine `activeByEngine` `WeakMap`, `observerRetry` backoff + single-log-line + `{ refused }` in `tapRuntime`, `StartDelegationOptions.freshRefusals`, shared `delegation.routeRecording` promise in `handleDelegationExit`, passing `freshRefusals` through startup/retry/fallback. | Kept branch's worktree/env/inline-brief/queuedReason paths and layered #175/#176/#178 fixes cleanly. Retained pre-#179 `no-quota` handling to match `cli/src/daemon/preflight.ts` on `HEAD`. |
| `cli/src/daemon/engine.ts` | `NEW_WORKER_RESERVE_MS`, `sessionPollMs`, `dependencyUnreadableMs`, `serverCancellationReason`, `maxWorkers`, `workerScopes`, `headroom()`, `runningWorkerCount`, `checkCapacity`, `evaluateDependencies`, `admitQueued`/`admitEntry` per-entry re-loop (`admittingEntries`/`admitEntryAgain` + `spawning` reservation), remote dep lookup, `reconcileOrphanedSessions`, `recoverLostEntry`, `scanOnlyEntries`/`fromScan`, `pidExecutionAliases`, `hasWorked`/`worked`, `watchServerCancel`, `writtenReport`, `nextEvent` abort signal & `timeoutMs <= 0`, `terminateGroup` (for pre-tracked post-spawn abort guard). | PR #175, #176, #178: `leftoverGraceMs`, `StoppedLeftoverProcess`, `processStartTime`, `catalogHarnessKey`, `prepareObserverRegistration`, `liveProcessGroup`/`readExecutionMatches`/`readPs` (with `maxAgeSeconds`), `isEight76RefusalLine`, `formatLeftoverProcessesList`/`Note`, `pendingExits`/`leftoverStopped`/`trackedDescendants`/`envChecked`/`stoppingEntries`/`markingObserverRefused`, `finalizing` as `Map<string, Entry>`, `polling`/`scanning` re-entrancy guards, `isCurrentRunning`, `byExecution` preference order, `liveMembers`/`isEntryAlive`/`stopTick`/`beginStop`/`recordLeftoverProcesses`, `markObserverRefused`/`markObserverRegistered`, `activeExecutionOwner`/`ownedByOtherProcess`, `register()` deduplication & ignoring secondary managed child PIDs & passing `resolvedSession` to `ensureBinding`, `spawn()` `PROJECTS_DAEMON_DIR` + `catalogHarnessKey` + ordering `ru:...:starting` before `launch.spawned` and `startTap` after, `handleChildExit`, `startTap` observer payload sanitization + refusal tracking, `cancel` via `beginStop`, `poll` leftover grace / process-tree liveness / `isEight76RefusalLine` / `beginStop`, `watchReport` via `liveMembers`, `watchStartup` `.catch(() => null)`, `markExited`/`finalizeEntry` recording `leftoverProcessesStopped`, `observerRefused`, `diedDuringStartup`, `ownedElsewhere`, `finalEndDetail`, and `summary()` emitting `unobserved: true`. | **Admission lock conflict:** main (#178) added a global `admitPending` re-loop flag, whereas the branch had already replaced global admission locking with non-blocking remote dependency prefetching + per-entry `admittingEntries`/`admitEntryAgain` re-loop + `this.spawning` capacity reservation. Kept the branch's per-entry re-loop design (strictly stronger under concurrent I/O while preserving re-loop semantics). |
| `cli/src/daemon/commands.test.ts` | All branch tests (headroom, `maxWorkers`, `--any` wait, `workerScopes`, etc.). | PR #176: `running (unobserved)` status and `children` formatting test. | Appended cleanly. |
| `cli/src/daemon/delegations.test.ts` | All branch tests (`worktree`, `includeBriefBody`, `PROJECTS_DAEMON_DIR`, `--after`, etc.). | PR #175, #176, #178: per-test `makeDaemonApi(delivered)`, `readMeminfo`, updated `buildWorkerPreamble` expectations, slow-I/O `routeRecording` race test, 876-refusal preamble test, observer backoff/single-log test, headless trusted write-access test. | Reconciled cleanly with branch's `makeDaemonApi` / `hermeticUsage` helpers. |
| `cli/src/daemon/engine.test.ts` | All branch tests (admission, headroom, `maxWorkers`, `--after` deps, remote dep lookup, `worked`, `recoverLostEntry`, server cancel, `nextEvent` abort, etc.). | PR #176 & #178: `existsSync`/`readFileSync`/`isProcessAlive` imports and the full `PROJ-180: Execution ends only when its process and descendants exit` suite (including PR #178's observer payload sanitization test). | Appended cleanly; all 100% passing across two runs. |
| `cli/src/daemon/usage-agy-buckets.test.ts` *(out-of-scope branch-only test)* | All existing AGY bucket tests. | Updated 1 test (`keeps refusing on an estimate when the live reading cannot be taken` -> `launches unverified on trust when a recorded estimate cannot be checked live (PROJ-169)`). | Required to align branch-only test from `5ed284fb` with PR #175's recorded-quota contract (`{ ok: true, unverified: true }`). |

Note: Other PR #178 items mentioned in the Brief (`checkMissingAccountWarning`, `accounts.ts`, `observer.ts` fast-exit bound, `outbox.ts`, `profiles.ts`, `taps/attach.ts`, `sdk/src/resources/agent-sessions.ts`) were already merged cleanly into `HEAD` by `4592abb0` and verified present.

---

## How it works now

- **Admission, headroom, worktrees, dependencies, and questions (branch):** `Engine` continues to enforce `maxWorkers`, `workerScopes`, memory headroom (`headroom()` / `formatHeadroom`), isolated git worktree creation (`--worktree`), `--after` local & remote dependency admission with per-entry re-looping, `worked` exit-fact detection, `queuedReason`, and `PendingQuestion` / `taskId: string | null` formatting.
- **Process-tree lifecycle & 876 resilience (PR #176 & #178):** Managed workers only end once the leader and tracked descendants exit (with leftover grace period and SIGTERM/SIGKILL tracking in `leftoverProcessesStopped`), 876 refusal lines never kill a worker, observer registration payloads are sanitized via `prepareObserverRegistration`, refused registrations back off with a single log line and mark the execution `running (unobserved)`, headless Claude/Codex workers receive trusted write access, `eight76 run` supports `--title` and auto-creates a parent orchestrator session, and route suspensions are deduplicated via a shared `routeRecording` promise per engine.
- **Usage preflight (PR #175 & #178 level):** Recorded exhaustions and quota suspensions trigger live-read/probe checks and rank candidates by tier, launching unverified on trust when no live answer is available rather than refusing on stale estimates. Full removal of `no-quota` refusal paths (PR #179) awaits merging `b8b1fcb0`.

---

## Verification

All heavy commands were run sequentially with `NODE_OPTIONS=--max-old-space-size=4096` and `--maxWorkers=1` on the 7 GB host.

| Check | Command | Observed Result |
| --- | --- | --- |
| SDK typecheck | `cd sdk && NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit` | **PASS** — exit 0, 0 errors |
| CLI typecheck (after final edit) | `cd cli && NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit` | **PASS** — exit 0, 0 errors |
| MCP typecheck (`delegate-tools.ts:100`) | `cd mcp && NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit` | **PASS** — exit 0, 0 errors |
| CLI daemon vitest (run 1) | `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/agent-runtime exec vitest run --maxWorkers=1 src/daemon` | **PASS** — `79 passed (79)` files, `850 passed \| 1 skipped (851)` tests (`209.06s`) |
| CLI daemon vitest (run 2) | `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/agent-runtime exec vitest run --maxWorkers=1 src/daemon` | **PASS** — `79 passed (79)` files, `850 passed \| 1 skipped (851)` tests (`209.57s`) |
| SDK agent-daemon + agent-sessions vitest | `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects exec vitest run --maxWorkers=1 src/agent-daemon src/resources/agent-sessions.test.ts` | **PASS** — `7 passed (7)` files, `43 passed (43)` tests |
| MCP delegate-tools vitest | `NODE_OPTIONS=--max-old-space-size=4096 pnpm --dir mcp exec vitest run --maxWorkers=1 src/delegate-tools.test.ts` | **PASS** — `1 passed (1)` file, `20 passed (20)` tests |
| `no-quota` grep check | `grep -rn "no-quota" cli/src mcp/src` | **BLOCKED (PR #179 unmerged)** — 20 hits across 9 files (see below) |
| 876 `docs.check` workflow | `projects_workflow` `docs.check` (`project: "PROJ"`, 13 changed paths) | **NOT RUN (denied by credential)** — `You may not check docs: project is outside the authorized scope` |

### Exact `grep -rn "no-quota" cli/src mcp/src` output (observed)

```text
cli/src/daemon/__tests__/fleet-acceptance.usage.integration.test.ts:411:      expect(lines[0]).toBe(`876-no-quota: ${model}`)
cli/src/daemon/__tests__/fleet-acceptance.usage.integration.test.ts:440:      expect(result).toMatchObject({ ok: false, code: 'no-quota' })
cli/src/daemon/__tests__/fleet-acceptance.usage.integration.test.ts:441:      expect(!result.ok && result.error).toContain('876-no-quota')
cli/src/daemon/preflight.ts:231:  | 'no-quota'
cli/src/daemon/preflight.ts:245:  'no-quota': 'projects/no-quota',
cli/src/daemon/preflight.ts:1255:        code: usage.reason === 'auth' ? 'auth-required' : 'no-quota',
cli/src/daemon/preflight.test.ts:74:      'no-quota': 'projects/no-quota',
cli/src/daemon/usage-preflight.test.ts:68:    expect(result.message).toContain('876-no-quota: claude-sonnet-5-5-high')
cli/src/daemon/delegate-cli.test.ts:465:          code: 'no-quota',
cli/src/daemon/delegate-cli.test.ts:467:            '876-no-quota: claude-sonnet-5-5\n  claude2 (claude)  exhausted',
cli/src/daemon/delegate-cli.test.ts:483:      code: 'projects/no-quota',
cli/src/daemon/delegate-cli.test.ts:484:      error: '876-no-quota: claude-sonnet-5-5\n  claude2 (claude)  exhausted',
cli/src/daemon/delegate-cli.test.ts:487:      'Error [projects/no-quota]: 876-no-quota: claude-sonnet-5-5 claude2 (claude) exhausted',
cli/src/daemon/usage-preflight.ts:224:    `876-no-quota: ${model}`,
cli/src/daemon/usage-command.ts:113:  return result.ok ? 0 : result.code === 'no-quota' ? 75 : 1
cli/src/daemon/usage-preflight-command.test.ts:35:    expect(out.log).toHaveBeenCalledWith(expect.stringContaining('876-no-quota: claude-sonnet-5-5-high'))
cli/src/daemon/delegations.ts:427:      ...(result.code === 'no-quota' || result.code === 'auth-required' ? { refusal: result.error } : {}),
cli/src/daemon/delegations.ts:603:    }, preflight.code === 'no-quota' ? 'usage-limit' : endReasonFor(preflight.code))
cli/src/daemon/delegations.ts:1210:      (started.code === 'no-quota' || started.code === 'auth-required')
mcp/src/delegate-tools.ts:38:  'no-quota': 'projects/no-quota',
```

---

## Not done

- **PR #179 (`b8b1fcb0` / `50da6381`, "quota never refuses a launch; orchestrators see live, dated quota readings")** is **not** applied because `HEAD` (`317ea779`) does not have `b8b1fcb0` as an ancestor (`git merge-base HEAD origin/main` = `1bb28920`). Specifically absent on `HEAD` outside the 12 files:
  - `sdk/src/usage-ledger.ts` (`currentUsageReadings`, `SUCCESSFUL_TURN_WINDOW`, `usageReadingAge`), `sdk/src/machines.ts` (`QuotaCheckIn`), `sdk/src/agent-daemon/protocol.ts` (`DaemonEvent.endDetail`)
  - `cli/src/daemon/preflight.ts` (still consumes `runUsageStep`'s `{ ok, reason, message, details, unverified }` and emits `code: 'no-quota'`), `cli/src/daemon/profiles.ts` (`findNextHealthyProfile`), `cli/src/daemon/notices.ts` (`end.refusal`), `cli/src/daemon/taps/runner.ts` (`onModelTurnSucceeded` still takes 0 args), `cli/src/daemon/usage-snapshot.ts` (does not exist), `cli/src/daemon/usage-command.ts`, `cli/src/cli.ts`, `cli/src/daemon/index.ts`, plus 20+ CLI test files
  - `mcp/src/fleet.ts` (`fleetCheckIn`), `mcp/src/delegate-tools.ts` (`'no-quota': 'projects/no-quota'`), `mcp/src/gateway/*`
  - `apps/api/src/*` (4 files) and `src/features/fleet/*` (3 files)
- Consequently, `grep -rn "no-quota" cli/src mcp/src` still reports the 20 pre-#179 references above.
- `docs.check` could not run under the delegated worker credential.

---

## Decisions taken and deviations

1. **Stopped at `1bb28920` (PRs #175, #176, #178) instead of hand-applying PR #179:** Reconciling the 12 files against `origin/main` (`b8b1fcb0`) alone fails TypeScript compilation across `sdk`, `cli`, and `mcp`; copying all 60 files of PR #179 without `git merge origin/main` would edit 48 out-of-scope files (including `apps/api/` and `src/features/fleet/`) and corrupt git merge ancestry. Stopping at `1bb28920` leaves the branch green for the `4592abb0` merge commit and makes the follow-up `git merge origin/main` straightforward.
2. **Resolved `mcp/src/delegate-tools.ts:100` in `sdk/src/agent-daemon/format.ts`:** Restoring the branch's `ChildStatus` (`executionId: string; taskId: string | null`) eliminated the `null` into `string` error in `mcp/src/delegate-tools.ts:100` without modifying `mcp/src/delegate-tools.ts`.
3. **Preserved per-entry admission re-loop over global `admitPending`:** In `cli/src/daemon/engine.ts`, kept the branch's `admittingEntries` / `admitEntryAgain` + `spawning` reservation model rather than downgrading to PR #178's single global `admitPending` lock.

---

## Out-of-scope edits

- `cli/src/daemon/usage-agy-buckets.test.ts` (lines 159–165): Updated 1 branch-only test (`keeps refusing on an estimate when the live reading cannot be taken` -> `launches unverified on trust when a recorded estimate cannot be checked live (PROJ-169)`) because PR #175 explicitly changed recorded-estimate behavior to launch unverified when no live reading is available.

---

## Notes for the orchestrator

1. **Index vs working tree (`MM` status):** The 12 restored files currently show `MM` in `git status --short` because the orchestrator's restore staged `b9a8ed0b` in the index while our edits live in the working tree. Stage all 13 code/test files plus this report file before committing:
   - `git add sdk/src/agent-daemon/format.ts cli/src/daemon/{classify,commands,commands.test,delegations,delegations.test,engine,engine.test,run-command,state,usage-agy-buckets.test,usage-ledger,usage-preflight}.ts plans/software-understanding/reports/merge-main-daemon-report.md`
   - Commit to finalize the `4592abb0` reconciliation (`38668ae460..1bb28920`).
2. **Bring in PR #179 (`b8b1fcb0`) with proper git ancestry:** After committing the green working tree, run `git merge origin/main` (which merges `1bb28920..b8b1fcb0`, PR #179). A dry `git merge-tree --write-tree HEAD origin/main` run during inspection showed only 3 conflicts outside the 12 files (`cli/src/daemon/offline-launch.ts`, `cli/src/daemon/preflight.ts`, `mcp/src/delegate-tools.ts`), plus any small conflicts in the usage/delegation files from the 12-file commit.
3. **Docs check:** Run `docs.check` with orchestrator credentials on the changed paths when committing/reconciling.
