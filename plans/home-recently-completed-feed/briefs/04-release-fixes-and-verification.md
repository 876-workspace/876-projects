# Release fixes and verification for the Home feed

Issue PROJ-805 · Plan `plans/home-recently-completed-feed/plan.md` · Worktree `/root/wt/home-feed-review`, branch `release/projects-home-feed`.

This branch already contains Phases 1 to 3 (closed issues feed data, the Recently completed card, the closed-time sort) plus `chore/projects-main-tree-changes` (Next.js config, AI plan notes, the Cursor provider icon, and removing the Home greeting header). Do not redo any of it. Make it release-ready.

## Do

1. `src/app/(app)/_components/home-data.test.tsx` still calls `HomeData({ canViewDelivery, agentsEnabled })`, but Phase 2 added `canViewCompleted` and `searchParams`. All 5 tests fail and `tsc` reports 3 errors. Update the test for the new props and add a case where `canViewCompleted` is false (the card's feed is not loaded).
2. Confirm `src/app/(app)/page.tsx` passes the new props after the greeting header removal, and that nothing still imports `home-header`.
3. Run the full web suite and fix anything this branch broke. Fix the code when a test exposes a real gap; update a test only when its expectation is out of date, and say which.

## Checks

- `pnpm test:web` (vitest.config.ts) — 0 failures.
- `pnpm --filter @876/projects-api exec vitest run src/modules/home-dashboard src/modules/issues` — 0 failures (generate the Prisma client first with a placeholder `PROJECTS_DATABASE_URL` if it is missing).
- `npx tsc --noEmit -p tsconfig.json` at the root and in `apps/api` — 0 errors.

## Report

Write `plans/home-recently-completed-feed/reports/04-release-fixes-and-verification-report.md`: what changed, checks with observed results, anything left. Do not commit.
