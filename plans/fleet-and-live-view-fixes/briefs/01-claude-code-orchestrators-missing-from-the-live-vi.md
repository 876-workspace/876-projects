# Claude Code orchestrators missing from the live view

Issue: PROJ-1080. Base: `main`. Branch: `fix/proj-1080-claude-code-orchestrators-miss`. Pull request into: `main`.

## Issue

Three Claude Code orchestrators run on hz-main under claude remote-control (mobile app), and the live view lists none of them as orchestrators.

## Summary
Claude Code orchestrators started from the Claude mobile app (through `claude remote-control`) do not appear in the live view as orchestrators. On 2026-12-20 three orchestrators were running and the live view showed none of them as orchestrators; their workers appeared as loose top-level rows.

## Steps to reproduce
1. On hz-main, run `claude remote-control --name <name>` and start a conversation from the Claude mobile app in `/root/projects/876` or `/root/projects/876-projects`.
2. Let the SessionStart hook run (it starts an 876 session) and launch a worker with `eight76 delegate --brief <id>`.
3. Open the live view, or call `projects_read` with `resource: session, action: list`.

## Expected behaviour
- One orchestrator row per running Claude Code conversation, showing its Execution id, Issue, harness (Claude Code), model, effort, account and machine.
- Every worker it launched nested under it.

## Actual behaviour
- Running on hz-main at 15:40 UTC: remote-control 923006 (claude2 config) with conversation pid 3108789; remote-control 2521604 with conversation pids 3153063 and 3174878. All three have cwd `/root/projects/876` and no `PROJECTS_EXECUTION_ID` in their environment (their sessions come from hooks).
- `eight76 fleet board` shows one of them: `orchestrator PROJ-1072 agex_01a293a6886c73a49e566d1966811799 [claude-code]`.
- `projects_read session list` (50 rows) does not contain `agex_01a293a6886c…` at all. The workers of all three orchestrators appear as separate top-level sessions with no parent shown (e.g. `agex_01a2940de20b…` "Launch preparation owner outside delegations.ts", "Finish the Invoice CRM build-out" ×3, "Machine-scoped daemon orphan check").
- The board and the session list disagree about what is running.

## Impact
The owner cannot tell who is running what. Three orchestrators sharing two machines is the case the live view exists for (fleet rules: "You are never the only orchestrator"), and it shows none of them. Workers cannot be traced to the orchestrator responsible for reviewing them.

## Environment
- hz-main, Claude Code 2.1.352/2.1.353, remote-control sessions from the Claude mobile app.
- Orchestrators run Claude Code.
- Projects Cloud (live), daemon build 8b3cb440a.

## Likely cause (to confirm)
Hook-started sessions are created as observed sessions without a role, and the session list only nests by `parentExecutionId` on launched Executions. The remote-control parent process is never recorded, so nothing marks the conversation as an orchestrator. The board derives "orchestrator" separately from the daemon's own table.

## Acceptance criteria
- [ ] Each running Claude Code conversation (remote-control, terminal or desktop) appears once as an orchestrator with harness, model, effort, account and machine.
- [ ] Workers launched through `eight76 delegate` from that conversation are nested under it.
- [ ] The live view, `eight76 fleet board` and the session list report the same set of orchestrators and workers.
- [ ] A conversation that ends disappears from the running set within one heartbeat interval.

Related: PROJ-1089 (harness), PROJ-1081 (calling sessions), PROJ-1085 (duplicates), PROJ-1086 (compact tree).

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1080`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/01-claude-code-orchestrators-missing-from-the-live-vi.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
