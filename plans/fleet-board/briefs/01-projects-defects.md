# Brief 01: fix the 876 Projects read and ghost-execution defects

Plan: `plans/fleet-board/plan.md` (read "The rule that governs every phase" and "Defects found"). This brief is Phase 0, plus the ghost executions found on 2026-11-30.

Work only in `/root/wt/plan-fleet-board` (branch `feature/fleet-board`, dependencies installed). Read `AGENTS.md` there first. Another orchestrator is working in `/root/projects/876-projects`; do not touch that checkout, its branch or its processes.

## Defect A: the MCP reads no records

Reproduce from any directory:
- `projects_read` `project` `list` returns `{}` / `totalCount: 0`.
- `projects_read` `issue` `list` (with or without `filter.project: "PROJ"`) returns 0.
- `projects_read` `issue` refs `PROJ-105`, `PROJ-276` and `project` refs `INV` and `PROJ` return "not found".
- `projects_read` `workspace` returns only a tenant id (`prjten_d0649ec2…`).
- A fresh `/root/.local/bin/876-projects-mcp` over stdio gives the same results. `eight76 doctor` (run in `/root/projects/876`) reports `projects api … responded 200` and the manifest resolves `INV (876 Invoice)`, so the API and the data exist.
- Credentials: `/root/.config/876/credentials.json` (flat file: `apiUrl`, `projectsApiUrl`, `apiKey`, `organizationId`, `userId: ""`, `version: 1`), API `https://projects-api.62-238-47-40.sslip.io` (hostbox, self-hosted Cloud). Never print the key.

Find the cause end to end: credential resolution (`mcp/src/config.ts` `resolveConfig`, `readCredentialsFile`), the tenant and organization the MCP resolves, and the API's handling of that identity. Suspects: the empty `userId`, a key that resolves to a different tenant than the CLI's, or a scope filter that silently returns empty lists instead of an error. Fix the cause. An identity that can see nothing must produce an error naming the cause, not an empty list. Add tests.

If the cause is in Cloud's hosted providers (the 876 monorepo `packages/projects-hosted`) or needs a server deploy, don't edit or deploy. Write the exact change and evidence in the report.

## Defect B: ghost executions

`fleet-reap` on hz-main reports 8 executions with status `running` on machine hz-main and no live process (e.g. `agex_01a22ce880fb77c5a88d924b23abc5b5`, `agex_01a22ce1af88701295faa3687a169dff`). Find why the daemon and server never reconcile them: the daemon observer, heartbeat lapse, `cleanup.ts`, `recovery-report.ts`, or the server's execution lease. Fix it so an execution whose process is gone, with its lease lapsed, is ended as lost (or the existing equivalent state) within one cleanup cycle. Don't fabricate a report for it. Add tests. Don't change the 8 records by hand; the fix must clear them when it runs.

## Defect C: `eight76 run` and `eight76 delegate` hang silently

On hz-main, 2026-11-30 ~15:00 UTC (installed build `abd0ee95` from `/root/wt/agent-tools-main`):
- `eight76 delegate --task noop --profile claude3-sonnet-medium --cwd <dir> --json </dev/null` and `eight76 run claude3-sonnet-medium …` print nothing for 75–120 s.
- The node process has no child, sits in `do_wait`, and holds one connected Unix stream socket (the daemon's).
- One background `run` exited 1 after a few minutes, with no Claude process ever started.
- Memory is fine (3.4 GB available, PSI 0, `fleet status` shows 1 of 3 workers), so it isn't memory admission.
- The other orchestrator's branch is named `fix/session-identity-and-cli-hangs`. Check `git log origin/main` and that branch's commits first. If they already fix this, say so and don't duplicate the work.

Find where the request waits: the CLI's daemon client, the daemon's launch or admission path, or a server call it makes. Fix it so a launch either starts or prints within 2 seconds what it is waiting for (queued position and reason). A failure exits non-zero with the reason. Add tests. Your own session was launched directly in tmux because of this defect; ignore that.

## Efficiency rule (applies to everything you write)

No model turns to learn state, no polling loops in agents, and no added MCP tools. See plan rules 1–6.

## Constraints

- No commits, pushes, branch changes, deploys, migrations against a shared database, or MCP writes. The orchestrator commits after review.
- One heavy command at a time, through `eight76 heavy` (for example `eight76 heavy --class check -- npx tsc --noEmit -p cli`). hz-main has about 3.5 GB free and another orchestrator's worker. Use scoped vitest runs with `--maxWorkers=1`, never the whole suite.
- Never delete, skip or loosen a test. Pre-launch: no compatibility shims or aliases.
- Don't touch `~/.876/profiles.json`, the running daemon, or other agents' processes.

## Report

Write `/root/wt/plan-fleet-board/plans/fleet-board/reports/01-projects-defects-report.md`. Include:
- the root cause of each defect, with file:line evidence;
- the files changed;
- each check with its real command and result;
- anything left for the orchestrator (a hosted-provider change, a rebuild, a deploy).
