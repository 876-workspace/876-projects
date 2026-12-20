# Orchestrators started in Rex not detected

Issue: PROJ-1088. Base: `main`. Branch: `fix/proj-1088-orchestrators-started-in-rex-n`. Pull request into: `main`.

## Issue

Orchestrators the owner starts directly in a Rex terminal do not appear in the live view as orchestrators.

## Summary
The owner sometimes starts orchestrators by hand inside a Rex terminal. Those sessions are not recognised as running in Rex and do not appear as orchestrators with runtime `rex`.

## Steps to reproduce
1. In Rex on hz-main or powerhouse, open a shell block and run `claude` in an 876 repository.
2. Check the live view and `eight76 fleet board`.

## Expected behaviour
The session appears as an orchestrator with runtime `rex`, its block ref, machine, harness, model and effort, and its workers under it.

## Actual behaviour
- Owner report 2026-12-20: orchestrators started this way are not picked up.
- The Rex forwarder (`cli/src/runtimes/rex-forwarder.ts`) tracks only Projects recipe blocks (labels matching `executionLabel`) and terminals adopted through a hook; a hand-started session in a plain shell block is neither, so nothing binds the hook session to the block.
- Not reproduced on 2026-12-20: no Rex block on hz-main held an orchestrator at the time of checking.

## Impact
Orchestrators running in Rex are invisible or show as plain observed sessions; Rex attach and cancel cannot be offered for them.

## Acceptance criteria
- [ ] A hook-started session inside a Rex block records the block ref (from the Rex environment) and runtime `rex`.
- [ ] It appears as an orchestrator in the live view and the board.
- [ ] Reproduction steps confirmed and covered by a test with a fake Rex environment.

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1088`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/09-orchestrators-started-in-rex-not-detected.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
