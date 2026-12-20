# Orchestrator session bound to another orchestrator's Issue

Issue: PROJ-1110. Base: `main`. Branch: `fix/proj-1110-orchestrator-session-bound-to`. Pull request into: `main`.

## Issue

The fleet board shows this orchestrator's session on PROJ-1093 (a top bar layout bug it never touched), after earlier showing it on PROJ-1072.

## Steps to reproduce
1. Run a Claude Code orchestrator on hz-main that works on the Rex Issues (PROJ-1062 to PROJ-1071) without running projects_session start --issue.
2. Read eight76 fleet board.

## Actual behaviour (2026-12-20)
- At 13:40 UTC: `orchestrator PROJ-1072 agex_01a293a6886c… [claude-code]` (PROJ-1072 is the plan Issue "Delegation decision support and agent activity history").
- At 17:10 UTC: `orchestrator PROJ-1093 agex_01a2945a0ea5… 88m [claude-code]`. PROJ-1093 is "Pinned top bar sits 1px high and truncates the view title", owned by another orchestrator's work.
- The orchestrator never claimed PROJ-1093.

## Expected behaviour
A session is bound only to an Issue it claimed or started on; without one it shows "no Issue". Another orchestrator's claim is never borrowed.

## Impact
The board tells other orchestrators that PROJ-1093 is being worked by the wrong agent, and the real work (Rex) shows no orchestrator.

## Acceptance criteria
- [ ] Hook-started sessions never inherit an Issue from another session, the shared no-Issue bucket or the most recent claim on the machine.
- [ ] The board shows the Issue the session claimed, or none.

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1110`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/27-orchestrator-session-bound-to-another-orchestrator.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
