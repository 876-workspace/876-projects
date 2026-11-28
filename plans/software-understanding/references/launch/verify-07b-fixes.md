# Verify the Phase 7 step B fixes (uncommitted, 876 monorepo)

Repository `/root/projects/876`, branch `feature/invoice-agreed-rules`. Read `/root/projects/876-projects/plans/software-understanding/reports/review-07b-fixes-report.md`. A second review fixed six findings in code (three approval-cancellation paths and three rounding gaps), but could not run anything because the host was out of memory. Memory is free now.

## Do
1. **Failing first.** For each of fixes 1 to 6, show that its test fails without the production change. Undo only that change in the working tree, run the test, then put the change back exactly. Do not use git stash, checkout or reset. Record each red result.
2. Run the new and touched suites, then the whole `@876/billing-api` suite, `@876/core` `src/lib/money/`, `@876/invoice` and `@876/invoice-app`. Fix every failure. A mock that is missing a new call (`resolveRoundingMode`, the approvals call) is fixed in the test's mock setup. A real failure is fixed in the code. Never delete, skip or loosen a test.
3. Typechecks: `@876/billing`, `@876/invoice`, plus `@876/invoice-app` and `@876/billing-api` with `NODE_OPTIONS=--max-old-space-size=6144`. Then `boundaries` (baseline 158, must not grow) and `api:contract:check`.
4. Look again at the report's nits and leave them unchanged. Note them for the orchestrator.

Every heavy command goes through `eight76 heavy`, one at a time, with `--maxWorkers=1`. If the host is busy, wait for the retry time `eight76 heavy` gives and run again; never bypass it.

Make no commits, pushes or Git state changes, and no MCP writes other than your own session and report. Use local or test databases only. If 876 refuses something, keep working; it is never a reason to stop, ask or wait. Work through the whole task in this run and write the report before you stop.

Report: add a `## Verification` section to `/root/projects/876-projects/plans/software-understanding/reports/review-07b-fixes-report.md`, update its verdict line, and list each command with its real result.

End with the 876 report line from your prompt.
