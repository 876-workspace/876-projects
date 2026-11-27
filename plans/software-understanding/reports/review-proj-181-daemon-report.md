# Review of the PROJ-181 daemon part: report

**Verdict: not mergeable as delivered; mergeable with the fixes below.** The structure is sound (unobserved running status, leftover grace through `beginStop`, backoff, forced trusted headless access). Two real defects were found and fixed (Blocker, Should fix), plus smaller ones. Nothing committed. The running daemon and `/root/wt/agent-tools-main` were not touched.

## Findings

### Blocker
1. **`isEight76RefusalLine` hid real harness failures.** `cli/src/end-reason.ts:142-147` matched the bare word `876-projects` and the bare word `eight76`. The repo and the main checkout are `/root/projects/876-projects`, so any harness line that names a path there matched. Probed lines (all returned true before the fix):
   - `Error: permission denied: /root/projects/876-projects/plans/x.md`
   - `Claude usage limit reached, resets at 5pm. cwd=/root/projects/876-projects`
   - `/root/bin/eight76 child: 429 usage limit reached`
   
   Failure scenario: a worker hits a real usage limit or permission denial and its line mentions the repo path. The line is filtered out, `classifyWorkerEnd` and `parseHarnessEnd` see no failure, and the end is reported as a plain exit, with no quota record, no reset time and no fallback. Real fixture lines such as `You've hit your usage limit` and `Invalid API key · Please run /login` were already safe (false).
   Fix: the names only match when not part of a path (`(?<![\w/.-])`), and the other patterns are word-bounded.

### Should fix
2. **Hook errors were swallowed silently, and a local bug was swallowed with them.** `cli/src/integration/hook-run.ts` (`ensureSession`, `connected`, `update`, `recover`, `isOpen`, `end`) used `.catch(() => undefined)`. Nothing was logged anywhere, and a thrown `TypeError` was treated like a refusal. Fix: `tolerate876` logs each distinct failure once per hook run to `<home>/hook-errors.log` and carries on; `TypeError`, `ReferenceError`, `RangeError` and `SyntaxError` are logged as "local bug" with their stack and rethrown.
3. **`PROJECTS_LEFTOVER_GRACE_MS=""` meant 0.** `Number('')` is 0, which passed the old `>= 0` check, so an empty or `0` variable stopped every leftover process immediately. Fix: `parseLeftoverGraceMs` (`daemon/index.ts`) accepts only positive numbers, ignores blank, and logs a warning for anything else.
4. **Observer retry never said it recovered, and its state outlived success.** `recordSuccess` kept `logged = true`, so a second outage logged nothing, and no recovery line existed. `directObserverRetries` (`daemon/index.ts`) was only cleared for managed executions. Fix: `recordSuccess` returns `{ recovered }` and resets the log-once flag; delegations, direct watchers and `taps/attach.ts` log `observer registration recovered for <key>`; the direct entry is deleted on success.
5. **Raised access was not logged.** A `standard` profile silently became trusted. `delegations.ts` now logs `... raised to trusted for headless launch <id>`.

### Nit
6. `taps/attach.ts` duplicated the backoff arithmetic and log-once set of `observer-retry.ts`. Fixed by using `createObserverRetryState` there.
7. `run-command.ts` re-exports `TRUSTED_ACCESS_FLAGS` only for existing importers; check for importers and drop the re-export in a later cleanup (left, no behaviour impact).
8. `engine.ts` `recordLeftoverProcesses` records a synthetic `process-group` entry when no members were found; the note then names a process that may not exist. Left.
9. `directObserverRetries` for unmanaged watchers keyed by `adapterInstanceId` is only dropped on success; tiny leak for watchers that never register. Left.
10. `engine.ts` poll loop is long (grace, deadline and stop in one block); readable but a candidate for extraction. Left.

## Checks per review point
1. Swallowed errors: see findings 2 and 5. Fixed.
2. Refusal line: finding 1. Fixed. Real quota fixture lines are not matched.
3. Forced trusted access: `headlessAccessFor` returns trusted for Claude and Codex only; used by `delegations.ts` (the T3 runtime returns earlier at `:564`), `offline-launch.ts` (T3 skipped at `:87`) and `native-worker-command.ts` (headless command by design). Interactive launches never go through it. The flag is not added twice. Logging added.
4. Startup failures: `classify.ts:129-140` still returns `startup_failed` for a never-started process (`exitCode` and `signal` null), for any exit when observer was not refused, and for a failed exit inside the 240 s startup window with no harness event. Only a refused observer with a late or clean exit becomes `exited`. Bad binary, missing auth and immediate crash remain `startup_failed`.
5. Leftovers: the grace branch only runs when the entry is not already stopping, so no double `beginStop`; the deadline branch is guarded the same way. The pending leader exit (PROJ-180) is kept, so the Execution ends with the leader's status plus the stopped list. Validation: finding 3.
6. Observer retry: finding 4. Per-delegation state is a closure and ends with the worker.
7. Code quality: findings 6 to 10.
8. Tests prove behaviour: see below.

## Fixes with failing-first tests
| Fix | Test | Evidence it failed first |
| --- | --- | --- |
| Refusal regex | `end-reason.test.ts` `isEight76RefusalLine` (3 tests) | 2 failed before the fix, 44 pass after |
| Hook logging, local bugs | `integration.test.ts` "logs a swallowed 876 refusal...", "does not swallow a local bug..." | failed with the logging path removed (3 failed incl. the existing refusal test) |
| Grace env | `daemon/leftover-grace.test.ts` | new function; the old inline `Number('')` is 0 |
| Recovery and log reset | `taps/observer-retry.test.ts` | new behaviour; not run against old code |
| Raised access log | `delegations.test.ts` trusted-access test now expects 3 log lines | added with the change; old code logged nothing |

## Do the existing tests fail without their production change?
Each change was undone in the working tree (backup copy, then restored byte for byte; no git stash, checkout or reset), the test run, then restored:
- Point 3, `headlessAccessFor` forced trusted: 2 failed (`delegations.test.ts` trusted write-access, `offline-launch.test.ts` offline codex).
- Point 4, `classify.ts` startup rule back to `managed && !connected`: 1 failed (unobserved clean exit stays `exited`).
- Point 5, leftover grace stop disabled: `engine.test.ts` failed with many timeouts (first six listed include the existing startup tests that wait for the stop; the leftover tests are among them). The run output was cut to six lines, so I did not name the leftover tests individually.
- Point 1, hook tolerance removed: 3 failed (the existing "still emits SessionStart guidance..." test and my two).
- Point 2, regex: shown above with real lines.

## Commands
| Command | Result |
| --- | --- |
| `cd cli && eight76 heavy --class check -- npx tsc --noEmit -p .` | Observed: no errors |
| `eight76 heavy --class test -- npx vitest run src/daemon src/end-reason.test.ts src/integration --maxWorkers=1` | Observed: 83 files passed, 952 tests passed, 1 skipped |
| `eight76 heavy --class check -- npx eslint <changed files>` | Observed: 3 errors, 1 warning, all pre-existing and untouched by this work (`prefer-const` at `daemon/index.ts:184-185`, `taps/attach.ts:792`; unused `usageAccountLabel` at `delegations.ts:83`). Nothing new. |

Changed by this review: `cli/src/end-reason.ts`, `cli/src/integration/hook-run.ts`, `cli/src/daemon/index.ts`, `delegations.ts`, `taps/attach.ts`, `taps/observer-retry.ts`, and tests `end-reason.test.ts`, `integration.test.ts`, `delegations.test.ts`, new `leftover-grace.test.ts`, new `taps/observer-retry.test.ts`.

## Not done
- The leftover-grace revert check output was cut to six lines, so the leftover tests are not named individually.
- Nits 7 to 10 left as listed.
