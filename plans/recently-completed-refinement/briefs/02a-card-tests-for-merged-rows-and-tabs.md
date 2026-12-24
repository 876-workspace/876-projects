# Card tests for merged rows and tabs

Plan: Recently completed card that leads with the work, Phase 2a. Child of Phase 2. Phases 1 and 2 ran in parallel; the orchestrator merged `feature/recently-completed-tabs` into `feature/recently-completed-refinement` and resolved every source file. Only the card test file is left.

## Objective

`src/features/home/recently-completed-card.test.tsx` covers both the Phase 1 rows and the Phase 2 tabs on the merged code, and every scoped test passes.

## Scope

Work in the worktree you are given. It is mid-merge (`git status` shows the merge in progress). Edit only `src/features/home/recently-completed-card.test.tsx`, and other test files under `src/features/home`, `src/app/api/home`, `src/app/(app)/_components`, `apps/api/src/modules/home-dashboard` and `sdk/src/resources/home-dashboard.test.ts` only if a test there fails on the merged code. Do not change non-test source; if a source bug blocks a test, describe it in the report instead. Do not commit, do not run `git merge --abort`, do not reset.

## Current state

- The test file has three conflict hunks. `HEAD` is Phase 1: fixtures for the new row union (`type: 'issue' | 'rollup'`, `key`, `attribution`), tests for row layout, rollup expand, preview line, no harness mark, no tick.
- `origin/feature/recently-completed-tabs` is Phase 2: `git show origin/feature/recently-completed-tabs:src/features/home/recently-completed-card.test.tsx`. Its `describe('Recently completed views')` block (pinned team first, URL over stored default, unoffered URL view, pin and default from the overflow menu, empty Mine points at the first team) is the part to keep. Its other tests use the old `kind`/`actor` row shape and are superseded by Phase 1's.
- The merged contract: `RecentlyCompleted` has `scopes: CompletedScopeOption[]` and `counts: { issues, agents, people }`. The card reads `initial.scopes`, so every fixture needs `scopes`. My projects for an admin sits in the overflow menu ("More completed views").

## Requirements

1. Resolve the three hunks: keep all Phase 1 row tests; add `scopes` to their fixtures (admin views: Everyone and Mine as tabs, My projects in overflow); scope-change tests open My projects through the overflow menu, as Phase 2 does.
2. Keep Phase 2's `Recently completed views` describe block with its mocks and fixtures, converted to the new row shape and `counts.issues`.
3. Empty-state expectations follow the merged card: Mine says "Nothing of yours in the last 24 hours"; other views say "Nothing completed yet".
4. Run, and make pass: `pnpm exec vitest run src/features/home src/app/api/home "src/app/(app)/_components"`; in `apps/api`, `pnpm exec vitest run src/modules/home-dashboard`; in `sdk`, `pnpm exec vitest run src/resources/home-dashboard.test.ts`. Then `pnpm exec tsc --noEmit -p .` only if the root project typecheck finishes in reasonable time; report the result either way.

## Deliverables

The resolved test file (no conflict markers anywhere: `git diff --check` clean) and `plans/recently-completed-refinement/reports/02a-card-tests-for-merged-rows-and-tabs.md` with Summary, Changed files, Verification (commands and results) and any source bug found.
