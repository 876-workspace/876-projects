# Final polish before the pull request

Corrective Brief for the whole branch (PROJ-302). Do not redo any phase and do not overwrite any phase report.

## Objective

Fix the problems below, which are the only failures this branch adds on top of `origin/main`. They come from a full typecheck, lint and test run on hostbox. Every other failure in that run also fails on a clean `origin/main`, so leave those alone.

## Fix these

1. **Type error** `src/features/reports/viewer/filters.ts:86`: the callback passed at column 58 doesn't match the filter type's parameter. This came in with phase 10.
2. **Type error** `apps/api/src/modules/coordination/saved-views.service.ts:223`: a conversion of the dashboard `{ tiles: … }` object to another type is rejected. This came in with phase 14. Type it properly instead of casting.
3. **Lint** `src/app/(app)/goals/[goalId]/_components/goal-detail-data.tsx:130`: `Date.now()` is called during render (`react-hooks/purity`). Compute the time outside render, the way other server data loaders in `src/app/(app)` do.
4. **Test** `src/app/(app)/_components/home-data.test.tsx`, "loads one metric batch per scope, a 7-day failure window, and fails soft". Phase 15 moved Home's failed read from 7 days to today. Update the test and its name to the new behaviour.
5. **Tests** `apps/api/src/modules/delivery/__tests__/delivery.delegations-http.test.ts`, "POST /delivery/delegations calls createDelegation and returns 201" and "…returns 409 without allowOpenDecisions…". Find which branch change broke them. Likely suspects are the Run-creator change (phase 18) or the merge with `origin/main` in `delivery.managed-delegation-service.ts`. Fix the cause.
6. **Placeholders**: replace the five `TODO(guidance)` texts in `mcp/` with real descriptions (`grep -rn "TODO(guidance)" mcp/src`). Each one names what it should describe: the metric definitions list, the batch metric calculation, and the `metric.get` parameters `keys` (at most 12), `scope` (organization, or a type with an id) and `window` (applies to every key). Also replace the `metric` resource summary in `mcp/src/gateway/summaries.ts` if it still reads like a placeholder. Write plain sentences in the style of the neighbouring descriptions.

## Rules

- Don't run `eight76 heavy`, a full typecheck or full suites. Run only the test files named above, directly, for example `cd apps/api && ../../node_modules/.bin/vitest run <file>`. The orchestrator reruns everything on hostbox.
- `node_modules` link to the main checkout, so `@876/projects/*` resolves to its older SDK. If a test can't load, use a temporary vitest config in `/tmp/claude-0/s/286014294904/scratchpad/` that aliases `@876/projects/*` to this worktree's `sdk/src`, and delete it afterwards. Don't leave config files in the repository.
- Don't commit.
- Write `plans/projects-insights/reports/15a-final-polish.md` with each item's cause, fix and test result.
