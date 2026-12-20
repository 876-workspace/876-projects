# Plan import times out on the first request

Issue: PROJ-1116. Base: `main`. Branch: `fix/proj-1116-plan-import-times-out-on-the-f`. Pull request into: `main`.

## Issue

eight76 plans import failed with a 15-second timeout on its first request and succeeded when run again straight away.

## Actual behaviour (2026-12-20)
`Could not import rex-delegation-and-activity: Projects API did not answer within 15 s (POST …/plan-imports) network/timeout`. Re-running the same command imported normally ("14 created … 0 conflicts"). Larger plans import in groups ("group 1 of 15") and took over a minute.

## Expected behaviour
The import either completes or reports progress; the first request is not cut off by a client timeout shorter than the server's work.

## Acceptance criteria
- [ ] Plan import uses an asynchronous job or a timeout sized to the plan, with progress.
- [ ] A timed-out import is safe to retry and says so.

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1116`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/33-plan-import-times-out-on-the-first-request.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
