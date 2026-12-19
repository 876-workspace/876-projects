# Restarted worker as a new attempt

Issue: PROJ-995
Repository: 876-projects, branch `feat/rex-restart-attempts` from `main` (Phase 4 runner #468, restart handling #467, fleet context #471 merged). Do not commit.
Decisions: D07 (agreed 2026-12-19: Projects owns restarts), D15, D02, D03.

## Objective

After a Rex server or host restart ends a session as `lost` or `interrupted`, Projects can restart the work as a new attempt on the same Execution, with the harness's own resume flags, and never as a continued process.

## Current code

- `cli/src/runtimes/rex-forwarder.ts` (#467) ends sessions as `lost` (Rex restarted) and `interrupted` (host restarted).
- `cli/src/runtimes/rex-runner.ts` (#468) starts a worker in a Rex block labelled with the Execution id.
- Resume support: find `resume.ts` (`RESUME_COMMANDS`, `resumeCommandFor`, `buildResumeMetadata`) with grep under `cli/src` and `sdk/src`.
- Execution attempts: grep the API delivery module for `attempt` to find how an Execution records attempts or retries; reuse it. If no attempt record exists, add the smallest field set (attempt number, previous runtime binding id, reason) to the runtime binding, with a Prisma migration under `apps/api/prisma/migrations`.

## Target shape

1. `eight76 restart --execution <id>` (and the MCP `delegate.restart` workflow if a restart workflow exists; otherwise only the CLI) builds a new recipe for the same Execution with the harness resume command from `resumeCommandFor` (session id from `buildResumeMetadata` when recorded, else a fresh start with the Brief), records a new attempt, and runs it with `runInRex`. It refuses only when the Execution is already running or finished successfully.
2. The new block label is the Execution id plus `#<attempt>`; the forwarder's label matching accepts that suffix and reports to the same Execution. The old block, if Rex restored it as a fresh shell, is closed, never adopted (D15).
3. No Rex resume command (OSC 7577) is registered by the wrapper.
4. Nothing restarts automatically: the forwarder only reports. Recovery reports and the session end detail say "restart with eight76 restart --execution <id>".
5. Update `decisions/D07-OPEN-who-restarts-a-harness-after-a-restart.md` text in your report (the orchestrator renames the file): agreed, Projects owns restarts, with what you observed.

## Tests

- Restart of a lost Execution builds a resume command for codex and claude, records attempt 2, labels `#2`, calls runInRex.
- Refused for a running Execution and for a successful one.
- Forwarder maps a `#2` label to the Execution and does not adopt a restored shell.
- Manual on powerhouse, only with a throwaway command (`sh -c "sleep 120"`) under a synthetic label, never a real worker: start, `systemctl --user restart rex` (XDG_RUNTIME_DIR=/run/user/0), confirm lost, restart, confirm attempt 2 runs. Close every test block afterwards and confirm `rex list` shows only the `eight76` session.

## Checks

Scoped vitest for every changed test file, tsc for cli, sdk, mcp and the API (generate Prisma first: `PROJECTS_DATABASE_URL=postgresql://x:x@localhost/x PROJECTS_DIRECT_DATABASE_URL=postgresql://x:x@localhost/x node src/scripts/prisma-generate.mjs` in apps/api).

## Report

Files, tests with output, manual results, D07 text.
