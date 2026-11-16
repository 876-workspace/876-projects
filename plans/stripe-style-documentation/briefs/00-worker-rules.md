# Rules for every worker in this plan

These apply to every worker in every phase. Every worker is Claude Opus (runbook §4).

1. Read your Brief with `brief_context` first. Then read `plans/stripe-style-documentation/plan.md` §1, §4 and §7, the decisions your Brief names, and `research/code-map.md` sections your Brief names. Read nothing else up front.
2. **Edit only the files your Brief owns** (plan §7). If you need a change in a file you do not own, stop and write it in your report as "needs <file>: <change>".
3. **No git writes.** No commit, branch, stash, push, rebase or reset. The orchestrator commits after review.
4. **No installs, no new dependencies,** unless your Brief names the dependency.
5. **No migrations applied.** Write migration files only when your Brief says so.
6. **Tests.** Run only the tests your Brief names, with `--maxWorkers=2`. Never more than two test processes at once on this host. No full typecheck of the monorepo. Run the package-scoped typecheck your Brief names.
7. **Never edit stored documentation, guidance in the database, or live data** (D02). Fixtures live in test files.
8. **Agent-facing text** (guidance, tool descriptions, check messages, template descriptions and shapes) is installed verbatim from `guidance/agent-text.md` or the decision that quotes it. Never reword it. If it does not fit, stop and report.
9. **No scratch, log or temporary files** in the repository.
10. **Never signal or stop processes you did not start.**
11. **Finish** with `execution_report_submit` (status final). It lists: summary; files changed; decisions applied; "How it works now" in plain words; checks as command, result, and observed, not run or could not run here; deviations; anything left. Then call `session_end` with `changedPaths`. Leave all changes uncommitted.
