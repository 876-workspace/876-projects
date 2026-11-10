---
brief: 06b-delegation-enforcement
status: complete
result: Server and daemon enforce model allow/deny lists, brief-size limits, depth and concurrency; observed denied-model children notify the parent.
worker:
  harness: claude-code
  account: claude2
  model: claude-sonnet-5-5
  effort: low
started: 2026-11-09T23:05:00Z
ended: 2026-11-09T23:35:00Z
attempt: 1
---

# Phase 6b report: Enforce model rules, size limits, depth and concurrency

## Outcome

Complete. `createDelegation` now loads the project delegation preferences, applies min(Run, preference) depth, refuses at the concurrent-worker limit, and checks explicit harness/model targets against the allow list, deny list and brief-size limits. The daemon fetches the same rules (fail open), filters candidate profiles, fails with `route-unavailable` when none remain, and skips the automatic fallback when `delegation.autoFallback` is `never`. A child attaching on a disallowed model produces one `policy.model-denied` notice for its parent without being stopped.

## Changes

| Path | Change |
| ---- | ------ |
| sdk/src/delegation-policy.ts (+ test) | New: `selectorMatches`, `checkModelPolicy`, `delegationRulesFromPreferences`, `DELEGATION_RULE_KEYS` |
| sdk/package.json, sdk/public-exports.json | `./delegation-policy` subpath |
| sdk/src/notices.ts | Added `policy.model-denied`, `usage.budget-warning` kinds |
| apps/api/src/http/errors.ts | Three error codes with guidance texts |
| apps/api/src/modules/delivery/delivery.managed-delegation-service.ts | Rules, depth, concurrency, explicit-target checks |
| apps/api/src/modules/delivery/delivery.notice-service.ts | `producePolicyModelDeniedNotice` |
| apps/api/src/modules/delivery/delivery.repository.ts | `countOpenChildren` |
| cli/src/daemon/delegations.ts | `fetchDelegationRules`, rules and briefSize passed to profile resolution, autoFallback check |
| cli/src/daemon/profiles.ts | Policy filtering, `route-unavailable` code |
| tests | managed-delegation-service, notices, profiles, delegations tests |

## Contracts added or changed

Errors: `projects/brief-size-exceeds-route` (422), `projects/model-not-allowed` (403), `projects/delegation-limit-reached` (409). Notice kinds `policy.model-denied`, `usage.budget-warning`. Daemon failure code `route-unavailable`. SDK subpath `@876/projects/delegation-policy`.

## Decisions taken and deviations

- Added `delegationRulesFromPreferences` and `DELEGATION_RULE_KEYS` in the SDK policy module so API and daemon parse preference values once.
- Exported `TERMINAL_EXECUTION_STATUS_LIST` from `delivery.lifecycle.ts` for `countOpenChildren`.
- The notice is a separate function `producePolicyModelDeniedNotice`, called from `delivery.runtime-service.ts` right after the connected notice (dedupe key `model-denied:<execution id>`).
- Daemon has no catalog family (`modelFamily: null`): family-only selectors are enforced server-side for explicit targets only. No SDK catalog lookup was used.
- Explicit `profile` or `harness`+`model` daemon targets are also checked against the rules; policy-blocked explicit profile/ad-hoc throws `route-unavailable`.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects exec vitest run src/delegation-policy.test.ts src/notices` | 13 passed | observed |
| `pnpm --filter @876/projects-api exec vitest run` managed-delegation-service, notices, delegation, delegations-http, runtime-service tests | all passed | observed |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/delegations.test.ts src/daemon/profiles.test.ts` | 28 passed | observed |
| CLI `tsc --noEmit` | clean | observed |
| eslint on changed source files | clean | observed |
| MCP tsc, SDK/API/web tsc | not run (MCP untouched; others forbidden on this host); types not checked on this host for sdk and apps/api | not run |

## Out-of-scope edits

- apps/api/src/modules/delivery/delivery.runtime-service.ts: calls the new notice function.
- apps/api/src/modules/delivery/delivery.lifecycle.ts: exports the terminal status list.

## Not done

none (`usage.budget-warning` is produced in Phase 08).

## Notes for the orchestrator

DB integration tests (`delivery.notices.integration.test.ts`) were not run. `producePolicyModelDeniedNotice` needs `organizationId`, so any other caller of the connected path must pass it.

## Orchestrator review

Accepted (attempt 1). SDK policy tests 13 passed; API delivery suite 723 passed (observed). Family-only selectors are server-side only (known gap, recorded in the report).
