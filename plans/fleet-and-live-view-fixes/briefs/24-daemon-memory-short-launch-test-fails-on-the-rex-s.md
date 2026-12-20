# Daemon memory-short launch test fails on the Rex stack

Issue: PROJ-1094. Base: `feat/rex-max-runtime`. Branch: `fix/proj-1094-daemon-memory-short-launch-tes`. Pull request into: feat/rex-max-runtime (PR #491); fix lands as a PR into that branch.

## Issue

daemon.integration.test.ts 'starts a launch and logs a warning while memory is short' fails on feat/rex-max-runtime (PR #491) and every branch stacked on it.

## Steps to reproduce
On feat/rex-max-runtime (74c838a89): pnpm --filter ./cli exec vitest run src/daemon/daemon.integration.test.ts -t 'memory is short'

## Actual behaviour
1 failed. Seen 2026-12-20 on powerhouse; also fails on feat/rex-report-output-usage.

## Expected behaviour
The launch starts and logs a memory warning (launch checks are advisory, D12 and PR #482).

## Acceptance criteria
- [ ] Find which PR in the stack (#477, #478, #482, #489, #490, #491) introduced the failure.
- [ ] The test passes on every branch of the stack before merge.

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1094`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/24-daemon-memory-short-launch-test-fails-on-the-rex-s.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
