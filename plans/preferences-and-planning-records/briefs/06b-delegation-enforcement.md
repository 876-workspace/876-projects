# Phase 6b: Enforce model rules, size limits, depth and concurrency

Size: M. Worker: **Claude Code Sonnet subagent, medium effort** (enforcement spans API and daemon; a mistake either blocks valid work or lets denied models run). Parent: `briefs/06-routing-and-features.md`, section "Enforcement (06b)". Depends on 06a and Phase 05 (accepted).

## Goal

When 876 launches a worker, it never uses a denied model, a model outside the allow list, or a model whose brief-size limit is below the Brief's size. It respects the delegation depth and concurrency limits. When it only observes a child on a disallowed model, it tells the parent. Proven by the API and CLI tests below.

## Context

- `createDelegation` (`apps/api/src/modules/delivery/delivery.managed-delegation-service.ts` ~87–330). Read it fully. It has `body.target` (`harness`, `model`, `effort`, `profile`), `targetRun.projectId`, the Brief when `body.briefId` is given (`brief.size` after 05a), `ancestry.depth`, and `body.parentExecutionId` or an equivalent field (check the schema).
- Preferences: `resolveForProject(organizationId, projectId, keys)` (05b, exported from `apps/api/src/modules/preferences/index.ts`).
- Catalog identity: `resolveCatalogModel(...)` (`apps/api/src/modules/ai-catalog/index.js`); always pass `recordObservation: false`.
- Open children: find a repository query listing executions by `parentExecutionId` (`grep -n "parentExecutionId" apps/api/src/modules/delivery/delivery.repository.ts | head`). If none fits, add `countOpenChildren(tenantId, parentExecutionId)` counting statuses that are not terminal. Check `EXECUTION_STATUSES` for the open statuses.
- Notices: `produceChildConnectedNotice(params)` (`delivery.notice-service.ts` ~66). Check how it inserts a notice and its recipient (the parent), and follow the same insert to produce `policy.model-denied`. Add `'policy.model-denied'` and `'usage.budget-warning'` to `EXECUTION_NOTICE_KINDS` (`sdk/src/notices.ts`); `usage.budget-warning` is produced in Phase 08.
- Daemon: `startDelegation` (`cli/src/daemon/delegations.ts` ~171) calls `resolveProfileWithSdk(host, projects, organizationId, { target, role, policy, now })` (`cli/src/daemon/profiles.ts` ~482). Read that function: how candidates are ordered, how suspended routes are skipped, and how fallback works. The automatic fallback after a quota failure is in `handleDelegationExit` (~516) or a helper it calls; find where "exactly one automatic fallback" happens.
- SDK `modelSelectorSchema`, `ModelSelector` and `formatModelSelector` (01b).
- Texts: `guidance/errors.md` rows 06 (`projects/brief-size-exceeds-route`, `projects/model-not-allowed`, `projects/delegation-limit-reached`); `guidance/runtime-text.md` §6 (`policy.model-denied`).

## Scope

You may change only:

- `sdk/src/delegation-policy.ts` (new) and its test
- `sdk/src/notices.ts`
- `delivery.managed-delegation-service.ts`
- `delivery.notice-service.ts`
- `delivery.repository.ts` (one count query, if needed)
- `apps/api/src/http/errors.ts`
- `cli/src/daemon/delegations.ts`
- `cli/src/daemon/profiles.ts` (candidate filtering only)
- tests for these

## Steps

1. **Pure policy** (`sdk/src/delegation-policy.ts`, reused by the API and daemon):

```ts
import type { ModelSelector, BriefSize } from './preferences/catalog.js'

export type ModelIdentity = { harnessKey: string | null; modelKey: string | null; rawModel: string | null; modelFamily: string | null }

export function selectorMatches(selector: ModelSelector, id: ModelIdentity): boolean {
  if (selector.harness && selector.harness !== id.harnessKey) return false
  if (selector.model && selector.model !== id.modelKey && selector.model !== id.rawModel) return false
  if (selector.family) {
    const fam = id.modelFamily
    if (!fam) return false
    if (selector.family.endsWith('*') ? !fam.startsWith(selector.family.slice(0, -1)) : selector.family !== fam) return false
  }
  return true
}

const SIZE_RANK: Record<BriefSize, number> = { small: 0, medium: 1, large: 2 }

export type PolicyVerdict =
  | { ok: true }
  | { ok: false; code: 'model-denied' | 'model-not-allowed' }
  | { ok: false; code: 'brief-too-large'; maxSize: BriefSize }

export function checkModelPolicy(
  id: ModelIdentity,
  rules: { allowed: readonly ModelSelector[]; denied: readonly ModelSelector[]; sizeLimits: readonly { selector: ModelSelector; maxSize: BriefSize }[] },
  briefSize: BriefSize | null
): PolicyVerdict {
  if (rules.denied.some((s) => selectorMatches(s, id))) return { ok: false, code: 'model-denied' }
  if (rules.allowed.length && !rules.allowed.some((s) => selectorMatches(s, id))) return { ok: false, code: 'model-not-allowed' }
  if (briefSize) {
    const limit = rules.sizeLimits.find((l) => selectorMatches(l.selector, id))
    if (limit && SIZE_RANK[briefSize] > SIZE_RANK[limit.maxSize]) return { ok: false, code: 'brief-too-large', maxSize: limit.maxSize }
  }
  return { ok: true }
}
```

   Export it through a subpath (`./delegation-policy`), following the existing pattern.
2. **Errors**: add the three codes with exact messages.
3. **Server** (`createDelegation`). After the Brief and Run are resolved and before `createManagedDelegation`:
   - Load `rules` with `resolveForProject(organizationId, targetRun.projectId, ['delegation.models.allowed', 'delegation.models.denied', 'delegation.briefSizeLimits', 'delegation.maxDepth', 'delegation.maxConcurrentWorkers'])`.
   - **Depth**: replace the comparison with `ancestry.depth > Math.min(targetRun.delegationMaxDepth ?? 2, maxDepth)`.
   - **Concurrency**: when the request has a parent execution, `countOpenChildren(...) >= maxConcurrentWorkers` → `projects/delegation-limit-reached` with `{ limit: \`${maxConcurrentWorkers} workers at once\` }`.
   - **Explicit target** (`requestedHarness || requestedModel`):
     1. Resolve the identity via `resolveCatalogModel({ tenantId, rawModelIdentifier: requestedModel, harnessKey: requestedHarness, recordObservation: false })`.
     2. Call `checkModelPolicy(id, rules, brief?.size ?? null)` (`brief` is the resolved Brief when `body.briefId` was given; a task-only delegation has no size).
     3. Map the verdicts:
        - `model-denied` and `model-not-allowed` → `projects/model-not-allowed` with `{ model: requestedModel ?? requestedHarness, allowed: rules.allowed.length ? rules.allowed.map(formatModelSelector).join(', ') : 'all except denied' }`;
        - `brief-too-large` → `projects/brief-size-exceeds-route` with `{ briefKey, size, model, maxSize }`.

     A target with only a `profile` is left to the daemon.
4. **Daemon** (`startDelegation`):
   - Before resolving the profile, fetch the rules with `projects.preferences.list(organizationId, { projectId, keys: [...the three model keys, 'delegation.autoFallback'] })`. `projectId` comes from the Execution's Run. If the Execution payload lacks it, read the Run with the SDK. On any error, continue with empty rules (fail open, principle 5).
   - Pass `rules` and `briefSize` into `resolveProfileWithSdk(…, { …, rules, briefSize })`. In `resolveProfileWithSdk`, skip candidate profiles whose `{ harness, model }` fails `checkModelPolicy`, using `modelFamily: null` because the daemon has no family. Family-only selectors therefore cannot be checked on the host, so also call `projects.aiCatalog` model lookup if such an SDK method exists (`grep -n "aiCatalog" sdk/src/client.ts`); otherwise document that family rules are enforced server-side for explicit targets only.
   - When **no** candidate remains, fail with code `route-unavailable` and message `No allowed model route for this Brief. Allowed: {list}.`. Add this text to `runtime-text.md` §6 under the heading "Daemon".
   - **Fallback**: where the single automatic fallback happens, skip it when `delegation.autoFallback === 'never'`.
5. **Observed children**: in `produceChildConnectedNotice` (or the code path that runs when a child attaches with a known model), evaluate `checkModelPolicy` with the child's identity (`harnessKey`, `modelKey`, `rawModelIdentifier`, plus family through `resolveCatalogModel(recordObservation: false)`) and `briefSize: null`. On `model-denied` or `model-not-allowed`, insert a `policy.model-denied` notice for the parent with the §6 text (`{child}` = the child's Brief key or execution id, `{model}` = the raw or canonical model). Never block or change the child.

## Tests to write

1. `delegation-policy.test.ts`: `selectorMatches` for harness, model key, raw id, exact family and `gemini-*`. `checkModelPolicy` for denied-beats-allowed, the allow list, size within and over the limit, and no size.
2. API `createDelegation`:
   - an explicit denied model gives `projects/model-not-allowed` with the exact message;
   - a large Brief targeted at `gemini-3.8-flash-high` (family limit small) gives `projects/brief-size-exceeds-route`;
   - an allowed target passes;
   - depth uses the minimum of the two limits;
   - concurrency at the limit is refused;
   - profile-only targets are not checked server-side.
3. The observed child on a denied model creates exactly one `policy.model-denied` notice with the exact text.
4. Daemon:
   - a denied candidate profile is skipped and the next allowed one is chosen;
   - no allowed candidate gives `route-unavailable` with the exact message;
   - `autoFallback: 'never'` gives no fallback attempt;
   - a preferences fetch failure gives no filtering.

## Done when

- `pnpm --filter @876/projects exec vitest run src/delegation-policy.test.ts src/notices` passes. Observed.
- `pnpm --filter @876/projects-api exec vitest run <managed delegation and notice tests>` passes. Observed.
- `pnpm --filter @876/agent-runtime exec vitest run src/daemon/delegations.test.ts src/daemon/profiles.test.ts` passes. Observed.
- The CLI and MCP typechecks are clean (CLI may be could-not-run-here).

## Not in this brief

Codex goal and trigger words (06c). Budget notices (Phase 08).

## Report

`plans/preferences-and-planning-records/reports/06b-delegation-enforcement-report.md`. Worker block: `claude-code / claude2 / sonnet / medium`.
