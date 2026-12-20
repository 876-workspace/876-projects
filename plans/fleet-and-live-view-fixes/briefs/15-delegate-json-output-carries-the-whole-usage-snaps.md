# delegate --json output carries the whole usage snapshot

Issue: PROJ-1098. Base: `main`. Branch: `fix/proj-1098-delegate-json-output-carries-t`. Pull request into: `main`.

## Issue

eight76 delegate --json prints the fleet's full usage payload (every account, window and text block) around the launch result, so callers must filter tens of kilobytes to find status and executionId.

## Steps to reproduce
eight76 delegate codex --brief <id> --json … (2026-12-20, hz-main).

## Actual behaviour
About 15 KB of JSON; the launch result (status, executionId, queuedReason) is buried after `accounts`, `underTenPercent` and a multi-line `text` quota block. One output was two JSON documents concatenated, which `json.load` rejects with "Extra data".

## Expected behaviour
A compact launch result: status, executionId, machine, route, warnings, queued reason. Usage only on request (--usage) or as a short warning.

## Acceptance criteria
- [ ] --json prints exactly one JSON document.
- [ ] Usage detail is omitted unless asked for.

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1098`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/15-delegate-json-output-carries-the-whole-usage-snaps.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
