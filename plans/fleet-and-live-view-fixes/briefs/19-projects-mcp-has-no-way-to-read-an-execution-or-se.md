# Projects MCP has no way to read an Execution or search Briefs

Issue: PROJ-1103. Base: `main`. Branch: `fix/proj-1103-projects-mcp-has-no-way-to-rea`. Pull request into: `main`.

## Issue

An orchestrator could not read an Execution, a single session or a Brief by title through the MCP while diagnosing launches and the live view.

## Actual behaviour (2026-12-20)
- `projects_read resource=execution` → Unknown resource "execution".
- `resource=session action=get` → "session has no action get"; only list.
- `resource=brief action=search` → no such action; brief list requires a run id; plan get requires projectId and planId (no slug).
- `resource=delegation get` on running Executions returns `data: {}`.
- No `eight76 briefs list`; Brief ids had to be found through plan → run → brief list.

## Expected behaviour
Read one Execution (state, runtime binding, harness, model, machine, parent, end reason, report), list Briefs by plan slug or title, and get a plan by slug.

## Acceptance criteria
- [ ] MCP execution get and a CLI `eight76 executions show <id>`.
- [ ] Brief list by plan slug, Brief search by title.
- [ ] Plan get by slug within a project.
- [ ] delegation get returns the launch record or a clear not-found.

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1103`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/19-projects-mcp-has-no-way-to-read-an-execution-or-se.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
