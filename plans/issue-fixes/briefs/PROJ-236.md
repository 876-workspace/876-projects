# Fix PROJ-236: granted capabilities and project scope for headless workers

## Objective
A worker launched with `eight76 run <profile> --grant <caps>` (and `eight76 delegate --grant`) must hold the granted capabilities and must reach every project its launcher can access, not only the Run's project.

## Evidence (Projects v0.1.0-rc.4, 2026-11-30)
- `eight76 run claude3-sonnet-low --cwd /root/projects/876 --grant issue.update,issue.transition,issue.create,goal.manage,issue.comment.write` → worker saw only INV (the 876 repo manifest's project), MCP offered no issue create or goal update actions, and updates failed with "Workers may only transition their assigned issue to in_progress or in_review."
- #222 added `--grant`; its report warned grants need "an online launch on a runtime that accepts the worker credential". #223 widened ordinary sessions, not delegated workers.

## Requirements
1. Trace `--grant` from `cli/src/cli.ts` / `cli/src/daemon/run-command.ts` through the daemon, token issuance (`apps/api/src/modules/delivery/delivery.delegation-service.ts`) and the worker's MCP environment. Make the issued credential carry the grants, and make the worker's MCP use that credential.
2. Make the MCP tool policy (`mcp/src/tool-policy.ts`, `tool-authorization.ts`) expose actions the credential holds (issue create/update/transition, goal update, comments), not just the worker role defaults.
3. Project scope: a worker whose credential holds a granted capability beyond the worker set (for example `issue.update` or `goal.manage`) may read and write across every project the launcher can access, capped by the launcher's live authority. Plain workers keep Run-project scope.
4. The assigned-issue-only transition rule must not apply when `issue.transition` was granted.
5. Tests for each, including a launch-path test from `eight76 run --grant` to an allowed cross-project issue update, and refusal beyond the launcher.

## Constraints
- 7 GB host: tests via `eight76 heavy --class test -- … --maxWorkers=1`, scoped. No full suites.
- Don't commit or switch branches. Leave `plans/software-understanding/` alone.

## Deliverables
Report at `plans/issue-fixes/reports/PROJ-236.md` (Report template in `.agents/rules/projects/templates.md`). Then exit.
