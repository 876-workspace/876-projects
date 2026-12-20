# Delegated Claude workers start without the 876 MCP tools

Issue: PROJ-1087. Base: `main`. Branch: `fix/proj-1087-delegated-claude-workers-start`. Pull request into: `main`.

## Issue

A Claude worker launched with eight76 delegate on claude4 was told the 876 MCP tools were not configured, so it cannot report or keep presence.

## Summary
A Claude worker launched with `eight76 delegate` on the newly added claude4 install started without the 876 Projects MCP tools, so it could not call `projects_context`, `execution.report` or `projects_session end`.

## Steps to reproduce
1. Add a new Claude install: `eight76 accounts add claude4 …`, `eight76 accounts map claude4 --harness claude --account claude4 --config-dir /root/.claude-account4`.
2. Launch: `eight76 delegate --brief <id> --profile claude4-sonnet-medium`.

## Expected behaviour
The worker has the 876-projects MCP server configured, keeps live presence and files its Execution Report.

## Actual behaviour (2026-12-20, powerhouse, agex_01a2940de20b…)
- The worker prompt said: "Full Brief (included because 876 MCP tools are not configured for this …)".
- The worker's report: "The 876 MCP tools were not available, so I did not call projects_context, execution.report or projects_session end."
- No Execution Report was filed; the live view showed it as "Waiting for the next prompt" throughout (PROJ-1083).

## Impact
Every worker on a newly added install runs invisible to Projects: no presence, no report, no status flow to the Issue.

## Acceptance criteria
- [ ] Mapping an install (`accounts map`) or the first delegate to it runs `eight76 mcp ensure` for that config directory.
- [ ] `delegate` refuses nothing but warns clearly when the target install has no MCP server, and fixes it when it can.
- [ ] A worker on claude4 files its Execution Report.

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1087`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/08-delegated-claude-workers-start-without-the-876-mcp.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
