# Hook-started sessions have no harness

Issue: PROJ-1089. Base: `main`. Branch: `fix/proj-1089-hook-started-sessions-have-no`. Pull request into: `main`.

## Issue

Executions started by harness hooks have no harnessKey, so the live view shows Unknown harness for Claude Code orchestrators and their sub-agents.

## Summary
Executions started by harness hooks have no `harnessKey`, so the live view and run pages print "Unknown harness" for Claude Code orchestrators and their sub-agents. The fleet board shows the same sessions as `[claude-code]`, so the information exists on the machine but never reaches the Execution record.

## Steps to reproduce
1. Start Claude Code on hz-main (terminal or remote-control from the mobile app) in an 876 repository so the SessionStart hook starts an 876 session.
2. Open the Run or live view that lists the session.

## Expected behaviour
The row shows the harness (Claude Code), the model and reasoning effort as the AI catalog names them, and the account.

## Actual behaviour
- The page shows "Unknown harness" because `execution.harnessKey` is null. Fallbacks: `src/features/delivery/components/run-runtime-data.tsx:134`, `run-transcripts-panel.tsx:135` and `:226`, `src/features/reports/components/ai-delivery-data.tsx:885`.
- `eight76 fleet board` shows `[claude-code]` for the same session, so the daemon knows the harness.
- Owner report 2026-12-20: every orchestrator currently running shows unknown harness.

## Impact
Model and effort attribution, usage per harness and the live view's main column are wrong for every hook-started session, which today is every orchestrator.

## Environment
hz-main and powerhouse, Claude Code 2.1.35x, Projects Cloud live, daemon build 8b3cb440a.

## Not the cause
The Rex work (PRs #477 to #492) is not merged or deployed; none of it touches hook session start.

## Likely cause (to confirm)
The hook path (`cli/src/integration/hook-run.ts`, `hook-normalize.ts`) starts or updates the session without passing harness, model and effort; the server's observer validation in `cli/src/projects.ts:66-73` requires `harnessKey` only for observer credentials, not for hook sessions.

## Acceptance criteria
- [ ] A hook-started Claude Code session records `harnessKey`, model and effort on start, and updates model and effort when they change mid-session.
- [ ] Codex, agy and opencode hook sessions do the same.
- [ ] No hook-started session shows "Unknown harness".
- [ ] Model and effort are resolved through the AI catalog for display.

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1089`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/02-hook-started-sessions-have-no-harness.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
