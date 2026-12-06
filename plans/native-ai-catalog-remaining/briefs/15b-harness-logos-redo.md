# Show the harness logos on live view cards, second attempt

Issue: PROJ-373 · Plan: Native AI catalog, Phase 15 (continuation) · Worker: Codex `gpt-6.1-terra` high

## Objective

Brief `15-harness-logos-on-live-view.md` was closed, but no code for it exists on `feat/native-ai-catalog` (checked 2026-12-06: no `HarnessLogo` or `harness-logo` in `src/`). Do everything Brief 15 asks, exactly as written there. Read it first; its Requirements, Constraints, Verification and Deliverables all apply.

## Where you work

Only in `/root/wt/native-ai-catalog`, branch `feat/native-ai-catalog`. A Phase 6 worker is removing `rawProfile` in `src/features/delivery/` and `src/features/projects/activity-agent.ts` at the same time: don't edit those three files; if a logo needs a change there, list it under "Left over". Don't commit, push, stash or reset.

## Constraints

Run no typecheck (a typecheck killed an earlier worker for lack of memory); the orchestrator runs one at the end. Run vitest by path with `--maxWorkers=1`. Set `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` to `postgresql://invalid:invalid@127.0.0.1:9/none`. If your quota runs out, write a partial report listing finished and unfinished files.

## Deliverables

Write `plans/native-ai-catalog/reports/15-harness-logos.md`: Summary, Changed files, Verification, Left over.
