# Phase 13a: Monorepo branch, Community pin bump and SDK refresh

Size: S. Worker: **orchestrator** (it pins an external commit; no worker). Parent: `briefs/13-cloud-model-guidance.md`. Depends on Phase 02 being accepted, committed and pushed in Community.

## Goal

Monorepo branch `feat/projects-model-guidance` pins the Community commit that contains Phase 02 and vendors the matching SDK, so 13b and 13c compile against `modelGuidance` and `model-guide`.

## Steps

1. In `/root/projects/876`, run `git status`. The main tree had another session's uncommitted sign-in work on 2026-11-08; do not touch it. If the tree is not clean, use a new worktree: `git worktree add /root/wt-cloud-model-guidance -b feat/projects-model-guidance origin/main`. Otherwise run `git fetch origin && git switch -c feat/projects-model-guidance origin/main`.
2. Community commit `C` = the Phase 02 commit on `origin/feature/preferences-and-planning-records` (or a later accepted phase commit).
3. Update `projects/pin.json` → `community.commit = C`, with a `description` naming the phases it includes. Follow the existing description style.
4. Prepare a clean Community checkout at `C` for the SDK import: `git -C /root/projects/876-projects worktree add /tmp/claude-ce-pin C` (detached). Then run `node scripts/import-projects-sdk.mjs --source=/tmp/claude-ce-pin` from the monorepo root. Check `scripts/import-projects-sdk.mjs` for flags such as `--existing` before running. This updates `vendor/projects-sdk/*` and `projects/pin.json`'s `sdk` block.
5. Run `pnpm install --frozen-lockfile=false` **only if** the import changes the tarball name referenced in a `package.json` (check `git diff --stat`). Then run `pnpm check:projects-sdk-drift -- --source=/root/projects/876-projects`.
6. Run `pnpm test:projects-hosted`. Fix only what the pin bump breaks. If Community contract changes between `06e5664d` and `C` (agent delegation, Phases 01–02) break hosted code beyond small type fixes, stop and record the list for the user.
7. Commit: `chore(projects): pin Community at <short C> with model guidance contracts`. No AI attribution. Push.
8. Remove the temporary worktree: `git -C /root/projects/876-projects worktree remove /tmp/claude-ce-pin`.

## Done when

- `projects/pin.json` and `vendor/projects-sdk/provenance.json` name commit `C`.
- The drift check reports 0 behind for the pinned commit.
- `pnpm test:projects-hosted` passes (observed).
- The commit is pushed.

## Report

`plans/preferences-and-planning-records/reports/13a-cloud-pin-and-sdk-report.md` (in the Community repository), including the list of any hosted breakages and how they were fixed.
