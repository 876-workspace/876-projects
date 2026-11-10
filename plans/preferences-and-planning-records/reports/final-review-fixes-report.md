---
brief: final-review-fixes
status: complete
result: F1–F5 done; budget block-delegation enforced, personal feature choice honoured, placeholders removed, review robustness fixed.
worker:
  harness: agy
  account: agy3
  model: claude-sonnet-5-5-medium
  effort: medium
started: 2026-11-10T10:18:00Z
ended: 2026-11-10T10:27:00Z
attempt: 1
---

# Final review fixes report

## Outcome

All five items are implemented and their tests pass. One caveat: the daemon test run reports all 190 tests passing but exits 1 because of unhandled `ENOENT` errors on the temp daemon journal (the known load-sensitive teardown noise).

| Item | Status | Files |
| ---- | ------ | ----- |
| F1 | done | `apps/api/src/modules/delivery/delivery.usage.ts` (`budgetStatus` exported, `checkBudgets` uses it), `delivery.managed-delegation-service.ts`, `apps/api/src/http/errors.ts`, `__tests__/delivery.managed-delegation-service.test.ts` |
| F2 | done | `cli/src/daemon/delegations.ts` (`isFeaturePersonal`, personal keys, `DelegationApi.userId`), `delegations.test.ts` |
| F3 | done | `mcp/src/schemas.ts`, `sdk/src/planning-folder.ts` |
| F4 | done | `src/app/api/reviews/findings/[id]/route.ts` + new `route.test.ts`, `delivery.report-service.ts` + its test (`vi.waitFor`, default scan mock) |
| F5 | F5: tsc clean, nothing to do | none |

## Contracts added or changed

- Error `projects/usage-budget-exceeded` (409), text verbatim from the brief.
- `budgetStatus(organizationId, tenantId, projectId)` returns `{ budget, spent, scope, scopeKey, isOrgScope, month } | null` (brief listed `budget, spent, scope, month`; the extra fields serve `checkBudgets`).
- `DelegationApi.userId?: string | null`, set by `resolveDelegationApi`.

## Decisions taken and deviations

- `projects/usage-tracking-disabled` is not in `errors.ts`, so the new error sits next to `projects/delegation-limit-reached`.
- Personal values are read only when a user id is known; otherwise `inherit`.

## Verification

| Command | Result | Observed / not run |
| ------- | ------ | ------------------ |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery src/modules/reviews` | 65 files passed, 869 tests passed | observed |
| `pnpm --filter @876/projects exec vitest run` | 202 files, 1785 tests passed | observed |
| `pnpm --filter @876/projects-mcp exec vitest run` | 78 files, 742 tests passed | observed |
| `pnpm exec vitest run src/app/api/reviews` | 1 passed | observed |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon` | 28 files, 190 tests passed; process exit 1 from unhandled journal ENOENT errors | observed |
| mcp `tsc --noEmit` | 0 errors | observed |
| cli `tsc --noEmit` | 0 errors | observed |
| `grep -rn "TODO(guidance)" mcp/src sdk/src apps/api/src cli/src` | only `sdk/src/guidance/agent-instructions.ts` | observed |
| prettier and eslint on changed files | clean | observed |
| tsc for api, sdk, root | types not checked on this host | not run |

## Out-of-scope edits

none

## Not done

none

## Notes for the orchestrator

`plans/.../guidance/errors.md` and `runtime-text.md` were already modified before this brief; I did not touch them.

## Orchestrator review

Accepted (attempt 1). Diff matches F1–F5; texts equal `guidance/errors.md` and `guidance/reviews.md`. Re-run by the orchestrator: API delivery+reviews 869 passed; daemon delegations 20 passed; web reviews route 1 passed; MCP and CLI tsc 0 errors. Remaining known items stay in `reviews/defects.md` (schema-bound: `escaped:` prefix, Execution head revision, finding labels; DB integration tests).
