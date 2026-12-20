# Agent tools on powerhouse never refresh while the main checkout is on a branch

Issue: PROJ-1099. Base: `main`. Branch: `fix/proj-1099-agent-tools-on-powerhouse-neve`. Pull request into: `main`.

## Issue

The daemon's local tools refresh skips every five minutes because /root/projects/876-projects is not on main, so powerhouse kept an old eight76 build and every command prints "this build is stale".

## Actual behaviour (2026-12-20, powerhouse daemon.log)
Every 5 minutes: `local tools refresh: skipped 5c88a62bb7a3: checkout is on fix/catalog-sync-and-request-volume, not main` and `software catalog sync needs EIGHT76_LOCAL_TOOLS_PROJECT or a valid .876/project.json`. Every eight76 command prints `this build is stale (sources changed since it was built)`. The installed build lives in /root/wt/agent-tools-main, which the refresh does not use.

## Expected behaviour
The refresh builds from its own checkout (/root/wt/agent-tools-main at origin/main), independent of the shared working checkout, and the stale warning compares against that checkout.

## Acceptance criteria
- [ ] Refresh fetches and builds /root/wt/agent-tools-main, never the shared checkout.
- [ ] The stale warning refers to the installed build's source, not the shared checkout.
- [ ] The software catalog sync is configured or stops logging every five minutes.
- [ ] Note: while PROJ-1073 is open, refresh to main breaks the heartbeat; pinning must be possible (an explicit pin setting).

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1099`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/16-agent-tools-on-powerhouse-never-refresh-while-the-.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
