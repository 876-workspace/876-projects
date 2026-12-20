# Worker checks miss tests for code the worker changed

Issue: PROJ-1120. Base: `main`. Branch: `fix/proj-1120-worker-checks-miss-tests-for-c`. Pull request into: `main`.

## Issue

A worker changed cli/src/daemon/engine.ts but ran only the tests its Brief named, so engine and daemon tests were first run by the orchestrator's review.

## Actual behaviour (2026-12-20, PR #498)
The worker's report lists four test files; the change rewrote 457 lines of engine.ts. Running src/daemon/engine and daemon.integration.test.ts afterwards: 227 passed, 1 failed (PROJ-1094).

## Proposed capability
eight76 offers a scoped check that derives test files from the diff (changed source files and their sibling or importing tests), and the worker preamble tells workers to run it before reporting. Reports list it as their main check.

## Acceptance criteria
- [ ] `eight76 check --changed` (or similar) runs tests for changed files and their importers, plus typecheck of touched packages.
- [ ] The worker preamble asks for it.

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1120`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/34-worker-checks-miss-tests-for-code-the-worker-chang.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
