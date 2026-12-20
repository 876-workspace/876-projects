# Same Claude Code session listed as several Executions

Issue: PROJ-1085. Base: `main`. Branch: `fix/proj-1085-same-claude-code-session-liste`. Pull request into: `main`.

## Issue

One sub-agent or orchestrator conversation shows up as several sessions with the same title and attempts.

## Summary
One agent conversation appears as several Executions with the same title and the same attempts, so the live view shows duplicates of the same sub-agent.

## Steps to reproduce
1. An orchestrator in Claude Code launches Sonnet sub-agents with the Agent tool on the CRM work (Invoice and Console).
2. List sessions.

## Expected behaviour
One Execution per sub-agent, nested under its orchestrator, for the sub-agent's lifetime.

## Actual behaviour (2026-12-20)
- "Finish the Invoice CRM build-out": `agex_01a2940e29e0…` (idle), `agex_01a2940c3606…` (ended), `agex_01a294096229…` (ended), all attempts `[7, 8, 9]`.
- "Inventory the CRM gaps in Invoice and Console": `agex_01a293eb0a87…`, `agex_01a293e92e11…`, `agex_01a293e01e06…`; "Inventory CRM gaps": `agex_01a293dfaf55…`, `agex_01a293deebd8…`.
- "Launch preparation owner outside delegations.ts": `agex_01a2940de20b…`, `agex_01a2940d2d5c…`, `agex_01a2940c65e1…`.
Some are relaunches after failures, which is expected; but idle copies stay listed and there is no link saying which replaced which.

## Impact
The owner counts more agents than are running and cannot tell which copy is live.

## Acceptance criteria
- [ ] A sub-agent (Agent tool) keeps one Execution for its lifetime.
- [ ] A relaunch records the earlier Execution as replaced and hides it from the running set.
- [ ] The running set shows each agent once.

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1085`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/07-same-claude-code-session-listed-as-several-executi.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
