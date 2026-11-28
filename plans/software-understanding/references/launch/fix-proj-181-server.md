# PROJ-181 (server part): observing a worker never needs work authorization

Work in `/root/projects/876-projects`, branch `feature/software-understanding`, only in `apps/api/src/modules/runtime/`, `apps/api/src/modules/harness-sessions/` and their tests. Read Issue PROJ-181 (`projects_read` resource `issue`, refs `["PROJ-181"]`, view `detail`). Another worker is reviewing access code in this tree (`software/project-access.ts`, route files and other modules); leave those alone. A third worker owns the daemon (`cli/`) side of PROJ-181; do not edit `cli/`.

## Owner's rule
"876 projects should not be blocking work." Work authorization gates only the work mutations it names: implementing, fixing, merging and the rest. Registering an observer, binding a runtime, heartbeats, telemetry, OTLP ingest and session start and end are records of work that is already happening. They never require work authorization.

## Do
1. Read `runtime.work-authorization.service.ts` (`authorizeTelemetryWork`, `bindAdmittedObserver`) and every caller. Find each path where observation or telemetry is refused for lack of work authorization (`projects/authorization-denied`, "has no eligible work authorization").
2. Write a test that reproduces the observed case first: a delegated child Execution whose calling harness session has no authorization events registers an observer and sends telemetry. It is refused today; it must succeed.
3. Change those paths so observation needs only the checks that prove who is calling: a valid observer or session credential, the right tenant, and an Execution that exists. Keep the tenant and identity checks. Never open access to another tenant's records, and keep work-mutation authorization exactly as it is.
4. Remove the code that is then dead. No second authorization helper.
5. Run the runtime and harness-session unit suites, plus `test:delivery-db`, once through `eight76 heavy` with `--maxWorkers=1` and `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID`, on the `127.0.0.1:55438` database its config names. Never delete, skip or loosen a test.

If 876 refuses or cannot be reached while you work, keep working and note it in your report; it never stops you. Make no MCP writes other than your own session and report, no commits, no Git state changes, no pushes or deploys. Never `.env`, `migrate dev`, `db push` or `reset`. Work through the whole task in this run and write the report before you stop.

Report: `plans/software-understanding/reports/fix-proj-181-server-report.md`: each refusing path (file:line), the failing-first test, the fix, and the commands with their real results.

End with the 876 report line from your prompt.
