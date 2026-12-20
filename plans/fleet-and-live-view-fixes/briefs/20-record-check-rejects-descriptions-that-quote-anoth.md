# Record check rejects descriptions that quote another agent's model

Issue: PROJ-1107. Base: `main`. Branch: `fix/proj-1107-record-check-rejects-descripti`. Pull request into: `main`.

## Issue

issues create refused an Issue description that described other orchestrators' models and efforts as evidence, with RECORD_RUN_DETAIL "move … to run settings".

## Steps to reproduce
eight76 issues create with a description that names an observed agent's model and effort as evidence.

## Actual behaviour (2026-12-20)
Two refusals of the form `RECORD_RUN_DETAIL: move "<model>, <effort>" to run settings — see projects/writing`, one quoting the model and effort, one quoting the harness name and effort.

## Expected behaviour
The rule targets an Issue's own run settings (which model should do the work), not evidence describing observed agents in a bug report.

## Acceptance criteria
- [ ] Text inside Actual behaviour, Environment or quoted evidence is not flagged.
- [ ] The refusal says which section it applied to.

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1107`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/20-record-check-rejects-descriptions-that-quote-anoth.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
