# Review of the PROJ-181 daemon part (uncommitted), then fixes

Work only in `/root/wt/proj168` (branch `fix/proj-180-agy-end-tracking`; PROJ-180 is committed at `b08271b5`). Review the whole uncommitted diff (`git diff` plus `cli/src/daemon/taps/observer-retry.ts`). Read `/root/projects/876-projects/plans/software-understanding/references/launch/fix-proj-181-daemon.md` (the task and the owner's rule) and `/root/projects/876-projects/plans/software-understanding/reports/fix-proj-181-daemon-report.md` (claims, not facts). Nobody has reviewed this code critically yet. It is the daemon and the hooks every worker on both machines runs through.

## Review
1. **Swallowed errors.** The hooks now swallow 876 errors from `ensureSession`, `connected`, `update` and `recover`. Is each one still logged once, somewhere a person can find it? "Never stop the worker" must not become "fail silently". Make sure a real local bug (a thrown TypeError, a bad argument) is not swallowed with the 876 refusals.
2. **`isEight76RefusalLine`.** It must recognise only 876's own refusal lines. Could a harness's real quota, auth or permission failure match it and be missed? Show the patterns and test them against real lines from `cli/src/daemon/quota-parsers.ts` fixtures.
3. **Forced trusted access** (`headlessAccessFor`). A headless Claude or Codex launch now always gets the skip-permissions flag, even when a profile says `access: standard`. Is that what happens? Is it limited to managed headless launches? Does it log that access was raised? Can an interactive launch get the flag by mistake?
4. **Running (unobserved).** `startup_failed` is now only for a process that never started or died during startup. Check that real startup failures (a bad binary, a missing auth, an immediate crash) still show as `startup_failed`.
5. **Leftover processes.** After the 2-minute grace, the tree is stopped through `beginStop`, and the Execution ends with the leader's exit status plus the stopped processes. Check the interaction with PROJ-180's pending-exit logic: no double stop, no Execution left running, and `PROJECTS_LEFTOVER_GRACE_MS` is validated.
6. **Observer retry.** Backoff from 5 s, doubling to 300 s, with one log line per worker. Check that the state is cleared when the worker ends, and that a later success logs that it recovered.
7. **Code quality.** No duplicate helpers, no dead code (`TRUSTED_ACCESS_FLAGS` moved but is also re-exported), clear names, readable `engine.ts`. Follow `/root/wt/proj168/AGENTS.md`.
8. **Tests prove behaviour.** For at least points 1 to 5, show that each key test fails without its production change: undo only that change in the working tree, run the test, then put the change back exactly. Do not use git stash, checkout or reset.

Findings: Blocker, Should fix, Nit, with file:line and a failure scenario. Write them to the report as you go.

## Fix
Fix every Blocker and Should fix, each with a test that fails first. Then run `cd cli && npx tsc --noEmit -p .`, `npx vitest run src/daemon src/end-reason.test.ts src/integration --maxWorkers=1`, and eslint on the changed files, through `eight76 heavy`, one at a time.

Do not restart, stop or rebuild the running daemon or `/root/wt/agent-tools-main`. No commits, pushes or Git state changes. No MCP writes other than your own session and report. If 876 refuses something, keep working; it is never a reason to stop, ask or wait. Work through the whole task in this run and write the report before you stop.

Report: `/root/projects/876-projects/plans/software-understanding/reports/review-proj-181-daemon-report.md`. Start with a verdict line, then the findings, the fixes with their tests, and the commands with their real results.

End with the 876 report line from your prompt.
