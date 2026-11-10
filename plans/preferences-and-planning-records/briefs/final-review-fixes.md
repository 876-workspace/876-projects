---
phase: final
size: medium
target: agy3 claude-sonnet-5-5-medium
scopePaths:
  - apps/api/src/modules/delivery/
  - apps/api/src/modules/reviews/
  - apps/api/src/http/errors.ts
  - cli/src/daemon/delegations.ts
  - mcp/src/schemas.ts
  - sdk/src/planning-folder.ts
  - sdk/src/reviews-handoff.ts
  - src/app/api/reviews/findings/
forbiddenPaths:
  - plans/
  - prisma migrations (no schema change in this brief)
---

# Final review fixes

Read `plans/preferences-and-planning-records/briefs/00-shared-rules.md` first and follow it (host limits, verbatim text, report front matter). Branch `feature/preferences-and-planning-records`, working tree `/root/projects/876-projects`. Do not commit.

## Goal

Fix the defects found by the orchestrator's final review of the branch. Each item names the file, the defect and the required behaviour. No schema changes and no new agent-facing text: every text you need is quoted here verbatim from `plans/preferences-and-planning-records/guidance/`.

## F1 (major): budget `block-delegation` is never enforced

`usage.budget` (`sdk/src/preferences/catalog.ts:333`) has `mode: 'warn' | 'block-delegation'`, but nothing refuses a delegation once the budget is exceeded. `checkBudgets` in `apps/api/src/modules/delivery/delivery.usage.ts` only creates warning notices.

1. In `delivery.usage.ts`, split the spend calculation out of `checkBudgets` into an exported `budgetStatus(organizationId, tenantId, projectId)` returning `{ budget, spent: Prisma.Decimal, scope, month } | null` (null when no budget, amount ≤ 0, or currency mismatch, as today). `checkBudgets` uses it; its behaviour stays the same.
2. In `delivery.managed-delegation-service.ts`, right after the `delegation-limit-reached` check (around line 316), call `budgetStatus` for the target Run's project. If `budget.mode === 'block-delegation'` and `spent >= amount`, return `getError('projects/usage-budget-exceeded', { params: { scope, period: month, spent: spent.toFixed(2), amount: String(budget.amount), currency: budget.currency } })`. Fail open: if `budgetStatus` throws, continue.
3. Add to `apps/api/src/http/errors.ts`, next to `projects/usage-tracking-disabled`, with httpStatus 409, this message verbatim:
   `The {scope} usage budget for {period} is used up ({spent} of {amount} {currency}, estimated). New delegations are blocked until the next period or until an admin raises the budget.`
4. Tests (unit, mocked like the neighbouring tests): block mode over budget → refused with that code; warn mode over budget → allowed; block mode under budget → allowed; `budgetStatus` throwing → allowed.

## F2: personal feature choice is ignored

`cli/src/daemon/delegations.ts` `fetchDelegationPreferences` always passes `'inherit'` to `effectiveFeature`. Plan §8: effective = the more restrictive of policy and the personal value (`featurePersonalKey(key)` from `@876/projects/agent-features`, user scope).

1. Add `featurePersonalKey(...)` for `codex-goals` and every `AGENT_FEATURES` key to the requested keys, and pass the person's `userId` to `projects.preferences.list` when the daemon knows it (the same user id `cli/src/daemon/api.ts:128` uses for `usage.tracking`; thread it through as an optional parameter). Without a user id, personal stays `inherit`.
2. Read the personal value with `isFeaturePersonal` (add it next to `isFeaturePolicy` if missing: `inherit | allow | ask | disable`) and pass it to `effectiveFeature` for `goal` and `allowedFeatures`.
3. Tests: policy `allow` + personal `disable` → not allowed; policy `disable` + personal `allow` → not allowed; personal missing → policy.

## F3: placeholder agent text

1. `mcp/src/schemas.ts:3147`: replace the `TODO(guidance): …` description of `correction` with, verbatim:
   `The Correction you were asked to carry out, when your prompt names one next to the Brief. Without it you receive no correction context.`
2. `sdk/src/planning-folder.ts:525`: delete the `// TODO(guidance)` comment. The format `problem: {path}: {message}` is now in `guidance/runtime-text.md` §7; the code already matches it.

## F4: review/finding robustness

1. `src/app/api/reviews/findings/[id]/route.ts:37`: wrap `await request.json()` in try/catch; invalid JSON returns 400 the same way a failed `safeParse` does. Add a route test for invalid JSON.
2. `apps/api/src/modules/delivery/delivery.report-service.ts:442`: the machine scan is awaited inside report finalize. Run it without awaiting (`void runMachineScan(...).then(...).catch(...)`, keeping the same two log lines) so report submission never waits for it. Update any test that awaited its side effects (use `vi.waitFor`).

## F5: type errors in `sdk/src/reviews-handoff.ts`

Run `cd mcp && npx tsc --noEmit`. If it reports errors in `sdk/src/reviews-handoff.ts`, fix them: the projects client returns `Result` (`{ data, error }`); unwrap each call and return an error result on the first `error`. Keep the exported function's signature. If tsc is clean, write "F5: tsc clean, nothing to do".

## Done when

- `pnpm --filter @876/projects-api exec vitest run src/modules/delivery src/modules/reviews` passes.
- `pnpm --filter @876/projects exec vitest run` passes.
- `pnpm --filter @876/projects-mcp exec vitest run` passes; `cd mcp && npx tsc --noEmit` and `cd cli && npx tsc --noEmit` report 0 errors.
- `pnpm --filter @876/agent-runtime exec vitest run src/daemon` passes (the known load-sensitive `daemon.integration` tests may be re-run alone).
- `pnpm exec vitest run src/app/api/reviews` passes.
- `grep -rn "TODO(guidance)" mcp/src sdk/src apps/api/src cli/src` prints only `sdk/src/guidance/agent-instructions.ts`.

## Report

Write `plans/preferences-and-planning-records/reports/final-review-fixes-report.md` using the implementation report template from the shared rules (front matter with `worker: { harness: agy, account: agy3, model: claude-sonnet-5-5-medium }`). One row per item F1–F5 with status and files, then the verification table (command, result, observed / not run).
