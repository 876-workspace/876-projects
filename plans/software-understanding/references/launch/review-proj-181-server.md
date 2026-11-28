# Review of the PROJ-181 server fix (uncommitted), then fixes

Work in `/root/projects/876-projects`, branch `feature/software-understanding`, only in `apps/api/src/modules/runtime/`, `apps/api/src/modules/harness-sessions/` and their tests. Review `git diff -- apps/api/src/modules/runtime apps/api/src/modules/harness-sessions` (including the two deleted files: `git show HEAD:<path>`). Read `references/launch/fix-proj-181-server.md` (the task and the owner's rule) and `reports/fix-proj-181-server-report.md` (claims, not facts). Another worker is fixing access code elsewhere in this tree; leave every other path alone.

## Review
1. **The rule holds.** Observer registration, binding, heartbeats, telemetry, OTLP ingest and session start and end need no work authorization. Work-mutation authorization (`harness-sessions/work-authorization.service.ts`, its routes and the hooks that read it) behaves exactly as before.
2. **Nothing else was lost with the deleted `runtime.work-authorization.service.ts`.** It also created or bound a `HarnessSession` onto the Execution, checked the session was active, and inherited the parent's session. Find every reader of `execution.harnessSessionId` and of the session-to-execution link: the live view, presence, `delegation` records, `execution_timeline`, Run membership, and the hooks in `/root/wt/agent-tools-main/cli/src/integration/`. If any of them still needs that link, restore it in the observer path without any authorization check.
3. **Ended executions.** Registration no longer requires a `queued` or `running` Execution. Check that telemetry for an ended Execution cannot change its status, reopen it, or revive heartbeats (PROJ-180 saw `projects/runtime-status-terminal`). Either keep accepting the data as records with a test proving the status cannot change, or refuse only status changes.
4. **Tenancy and identity.** Every lookup is scoped to the caller's tenant. A credential from one organization cannot register against another organization's Execution or session. Cross-session, cross-project and cross-harness mismatches are still refused.
5. **Tests.** Every behaviour that the deleted `runtime.work-authorization.service.test.ts` covered, apart from the intended refusal, is still covered somewhere. None loosened.
6. **Code quality.** `fallbackHarnessKey` on `claimBindingForExecution`: is a fourth optional parameter the clearest way? No dead code, no duplicate helper, clear names.

Findings: Blocker, Should fix, Nit, with file:line and a failure scenario. Write them to the report as you go.

## Fix
Fix every Blocker and Should fix, each with a test that fails first. Then run the runtime and harness-sessions unit suites and `test:delivery-db` once through `eight76 heavy`, with `--maxWorkers=1` and `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID`, on the `127.0.0.1:55438` database its config names.

Make no MCP writes other than your own session and report, no commits, no Git state changes, no pushes or deploys. Never `.env`, `migrate dev`, `db push` or `reset`. Never delete, skip or loosen a test. If 876 refuses something, keep working; it is never a reason to stop, ask or wait. Work through the whole task in this run and write the report before you stop.

Report: `plans/software-understanding/reports/review-proj-181-server-report.md`. Start with a verdict line, then the findings, the fixes with their tests, and the commands with their real results.

End with the 876 report line from your prompt.
