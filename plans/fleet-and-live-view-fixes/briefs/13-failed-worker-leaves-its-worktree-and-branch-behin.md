# Failed worker leaves its worktree and branch behind

Issue: PROJ-1104. Base: `main`. Branch: `fix/proj-1104-failed-worker-leaves-its-workt`. Pull request into: `main`.

## Issue

A Codex worker that ended with usage-limit at startup left its worktree and branch, so the next launch with the same --worktree branch failed.

## Steps to reproduce
1. eight76 delegate --brief <id> --profile codex-sol --worktree feat/rex-leftover-cleanup … while Codex is out of quota.
2. The worker ends (usage-limit). Relaunch with the same --worktree branch.

## Actual behaviour (2026-12-20, powerhouse)
Second launch: `Error [projects/workspace-not-installed]: Command failed: git worktree add -b feat/rex-leftover-cleanup …`. /root/.876/worktrees/876-projects-agex_01a29411f79f… still held the branch with no changes and no commits. Removal needed `git branch -D` by hand.

## Expected behaviour
A worker that ends without changes has its delegate-created worktree and branch removed; a relaunch onto an existing empty branch reuses it.

## Acceptance criteria
- [ ] Clean worktrees of ended workers are removed with their branch when it has no commits beyond base.
- [ ] Relaunch onto an empty existing branch succeeds.

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1104`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/13-failed-worker-leaves-its-worktree-and-branch-behin.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
