# delegate refuses a plan folder missing from the caller's checkout

Issue: PROJ-1095. Base: `main`. Branch: `fix/proj-1095-delegate-refuses-a-plan-folder`. Pull request into: `main`.

## Issue

eight76 delegate --plan-folder fails with workspace-not-installed when the plan lives on another branch than the caller's checkout, even with --worktree --base set to a branch that has it.

## Steps to reproduce
1. On powerhouse, /root/projects/876-projects is on fix/catalog-sync-and-request-volume (another orchestrator's branch).
2. Run eight76 delegate --brief <id> --worktree feat/rex-launch-owner --base origin/feat/rex-max-runtime --plan-folder plans/rex-delegation-and-activity.

## Actual behaviour (2026-12-20)
`Error [projects/workspace-not-installed]: Plan folder plans/rex-delegation-and-activity has no committed files in the caller's HEAD.` The launch only worked after dropping --plan-folder.

## Expected behaviour
The check reads the plan folder from the launch's base (or from 876 Projects, where the plan is imported), not from whatever branch the shared checkout happens to be on.

## Impact
Orchestrators on a shared machine cannot pass the plan folder, so workers lose the local Brief and report paths.

## Acceptance criteria
- [ ] With --worktree and --base, the plan folder is resolved from the base ref.
- [ ] Without --worktree, the error names the branch it looked at and suggests --base.

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1095`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/12-delegate-refuses-a-plan-folder-missing-from-the-ca.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
