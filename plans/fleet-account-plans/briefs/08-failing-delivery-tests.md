# Fix the failing Brief context and worker access delivery tests

Issue: PROJ-722 · Plan: Fleet account plans, machines and installed tools, Phase 8 · Worker: Gemini Neon high

## Objective

Make the 11 failing tests in `delivery.brief-context.test.ts`, `delivery.agent-authority-inheritance.test.ts` and `delivery.brief-review-fixes.routes.test.ts` (all in `apps/api/src/modules/delivery/__tests__/`) pass, by fixing the tests' mocks or the code they cover, whichever is wrong.

## Where you work

Main checkout `/root/projects/876-projects`, branch `fix/ai-catalogue-current-data`. Shared tree: never `git checkout/switch/stash/reset/clean/commit`. Change only those three test files, their shared test helpers, and source code only if the test proves a real defect (say which in your report).

## Facts

- Run: `cd apps/api && pnpm vitest run --config vitest.config.ts src/modules/delivery/__tests__/<file>`.
- `delivery.brief-context.test.ts`: `readModelGuidanceBody is not a function`. `delivery.context-service.ts:33,826` imports it from `../guidance`; the test's `vi.mock` of the guidance module lacks it.
- The other two files show Prisma `DriverAdapterError` and unmet mock expectations: find whether they reach the real database through an unmocked import; if they truly need a database, move them to the matching DB config (`vitest.delivery-db.config.ts`) instead of the unit config, and say so.

## Done when

`cd apps/api && pnpm vitest run --config vitest.config.ts src/modules/delivery` shows none of these files failing. Report the cause of each failure.
