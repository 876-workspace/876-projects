# Verify the live view stack on current main

Issue: PROJ-788. Work in `/root/wt/projects-live-view` on foxy-boxy, branch `intake/live-view-stack`. Never use `/root/projects/876-projects`. Do not commit or push.

The branch is #89 (`feat/live-view-retry-launch`, which contains #85 to #88) merged with current `origin/main`, with no conflicts. The author reported passing tests and builds on an older main.

## Task

1. Review `git diff origin/main` for correctness, especially `apps/api` `delivery.relaunch-service.ts`. It must take the Brief, role, Run, parent, claim and machine only from the ended execution and its own `delegate_start` record, never from request input. It must also check that the caller may relaunch that execution.
2. Run the changed test files in `src/features/agents`, `src/features/projects/plans`, `apps/api` (relaunch and daemon command) and `sdk` (resources), one command at a time, with `NODE_OPTIONS=--max-old-space-size=2048`.
3. Run `tsc --noEmit` for the web root, `cli` and `sdk`, one at a time. For `apps/api`, compare the error count with `origin/main`: the stack must add none.
4. Fix real defects in source and add a test for each fix.

## Report

Write `plans/live-view-stack-intake/reports/01-verify-live-view-stack.md`: your findings, the commands you ran with exit codes, and any fixes.
