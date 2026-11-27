# Review of the PROJ-180 daemon fix (uncommitted), then fixes

Work only in `/root/wt/proj168` (branch `fix/proj-180-agy-end-tracking`). Review the whole uncommitted diff (`git diff`, 6 files in `cli/src/daemon/` and `cli/src/integration/`). Read `/root/projects/876-projects/plans/software-understanding/references/launch/fix-proj-180.md` (the task) and `/root/projects/876-projects/plans/software-understanding/reports/fix-proj-180-report.md` (claims, not facts). This is the daemon that supervises every worker on both machines. A mistake here ends live work or leaves processes running untracked.

## Review
1. **Correctness.** An Execution ends only when its leader and every live descendant or process-group member have exited, or after the daemon has stopped them. Check the cases: normal exit with a surviving descendant; cancel; max-runtime; a startup quota or auth stop; a fatal signal; a daemon restart that replays the journal; PID reuse; a descendant that ignores SIGTERM. Can any path now leave an Execution running forever, for example a long-lived background service a worker started on purpose, or a zombie? Can it end too early?
2. **The hijack fix.** Hooks inside a delegated worker (`PROJECTS_DELEGATION_TOKEN` set) no longer register a PID, start a daemon or call `watch.register`. Does that break the cases where a delegated worker's hook must still report, such as todos, turns and reports? `register()` and `finalizeEntry()` refuse executions owned by another process. Check that a legitimate re-attach after a daemon restart still works.
3. **`PROJECTS_DAEMON_DIR`** reaches every managed launch, and any existing value is kept.
4. **Cost.** The process scan in `observer.ts` (`liveProcessGroup`, `readExecutionMatches`, `/proc` reads) runs on each poll for each entry. With 4 to 6 workers, is it bounded? It must not read every process's environ on every tick if a cheaper check works.
5. **Code quality.** One process-tree owner (reuse `descendants()`); no duplicate kill or escalation helper beside the existing `terminateGroup`; no dead code; clear names; `engine.ts` stays readable. Follow `/root/wt/proj168/AGENTS.md`.
6. **Tests.** The 7 new tests prove the behaviour, not the implementation. None deleted, skipped or loosened.

Findings: Blocker, Should fix, Nit, with file:line and a failure scenario. Write them to the report as you go.

## Fix
Fix every Blocker and Should fix, each with a test that fails first. Then run `cd cli && npx tsc --noEmit -p .`, `npx vitest run src/daemon src/end-reason.test.ts src/integration --maxWorkers=1`, and eslint on the changed files, through `eight76 heavy`, one at a time.

Do not restart, stop or rebuild the running daemon (`/root/.876/daemon`) or `/root/wt/agent-tools-main`, and do not stop the extra daemons under `/root/agy2-home` and `/root/agy3-home`: live workers depend on them. No commits, pushes or Git state changes. No MCP writes other than your own session and report. If 876 refuses something, keep working; it is never a reason to stop, ask or wait. Work through the whole task in this run and write the report before you stop.

Report: `/root/projects/876-projects/plans/software-understanding/reports/review-proj-180-report.md`. Start with a verdict line, then the findings, the fixes with their tests, and the commands with their real results.

End with the 876 report line from your prompt.
