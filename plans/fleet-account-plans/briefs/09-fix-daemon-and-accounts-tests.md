# Fix the daemon and accounts test failures on the fleet branch

Issue: PROJ-702 · Plan: Fleet account plans, machines and installed tools, Phase 9 · Worker: Gemini Neon high

## Objective

Every test below passes. For each, find whether this branch's changes (Phases 1 to 5 and 8: plan detection, catalogue plan on account, account machines and registry, installed tools, remote cancel) broke it, and fix the code or update the test to the intended new behaviour. Never weaken a test to hide a real defect.

## Where you work

Main checkout `/root/projects/876-projects`, branch `fix/ai-catalogue-current-data`. Shared tree: another worker edits `src/features/fleet/**` and `src/app/(app)/fleet/**`; do not touch them. Never `git checkout/switch/stash/reset/clean/commit`. Use `git diff -- <file>` to see what the branch changed.

## Failing tests

API (`cd apps/api && pnpm vitest run --config vitest.config.ts <file>`):
- `src/modules/delivery/__tests__/delivery.accounts.test.ts` › converges two machines sharing one subscription account into 1 Account, 1 window set, and 2 AccountInstances: `expected 'organization' to be 'private'` (visibility). Likely from Phase 2/3 changes in `delivery.accounts-service.ts` / `delivery.quota-windows.ts`.

CLI (`cd cli && pnpm vitest run <file>`):
- `src/daemon/engine.test.ts` › sends the terminal updates before acknowledging a queued cancellation (likely the remote cancel change in `command-channel.ts`/`commands.ts`).
- `src/daemon/fleet-board.test.ts` › lists live orchestrators on each machine with Issue and running worker count.
- `src/daemon/daemon.integration.test.ts` › applies a lower worker limit before spawning a launch already in admission; picks up a worker limit override change while running; picks up a worker limit override remove while running (`delegate-admission.ts` changed).
- `src/daemon/__tests__/fleet-acceptance.live.integration.test.ts` › L2 delegated Claude worker with two sub-agents.
- `src/daemon/__tests__/incident-replay.integration.test.ts` › 19 native child attaches by env or process ancestry; 10 quota exhaustion suspends the account bucket.

Integration tests may depend on the environment (a live daemon runs on this machine). If one fails identically with the branch change reverted in your head (read the code paths), and only because of the environment, say so with evidence and make it hermetic (temp HOME, no real daemon socket) rather than skipping it.

## Done when

`cd apps/api && pnpm vitest run --config vitest.config.ts src/modules/delivery` and `cd cli && pnpm vitest run src/daemon` both pass. Report the cause of each failure.
