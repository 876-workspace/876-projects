# Codex usage readings disagree within an hour

Issue: PROJ-1097. Base: `main`. Branch: `fix/proj-1097-codex-usage-readings-disagree`. Pull request into: `main`.

## Issue

Codex showed 24% of the five-hour window used at 14:23 UTC and limit reached shortly after 15:30 UTC, with no Codex work launched by this orchestrator in between.

## Steps to reproduce
eight76 usage snapshot --refresh at 14:23 UTC and eight76 fleet status at ~15:35 UTC on 2026-12-20 (hz-main).

## Actual behaviour
- 14:23: `codex/five_hour: 24% used · available`, `codex/weekly: 26% used`.
- ~15:35: `codex (openai) · ChatGPT Plus · limit reached · next known availability 2026-12-20T18:55:06Z`, alongside a second entry `codex (codex) · plan unknown · reading stale · machines: none`.
- Only one 4.6k-token probe ran on Codex in between from this orchestrator; other orchestrators may have used it, but nothing shows who.

## Expected behaviour
Readings and limits agree, and a jump to the limit can be explained from recorded usage per Execution.

## Acceptance criteria
- [ ] The two codex account entries are one account (see PROJ-1046).
- [ ] A limit-reached reading shows its source and time, and the usage that led there by Execution.
- [ ] Covered by the usage accuracy check (PROJ-1048).

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1097`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/23-codex-usage-readings-disagree-within-an-hour.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
