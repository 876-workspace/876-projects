# Add module registry fields and one module resolver

## Objective

Every Projects module declares its tier, default, dependencies, required capabilities and parent entitlement; one pure SDK function resolves module states with a reason; the API uses it for `GET /modules` and session guards. Defaults do not change in this phase: every module keeps `enabledByDefault: true` until Phase 3, so no organization sees a difference yet.

Tracking: Issue PROJ-822; plan "Product modules and simplified navigation", Phase 1; Branch: `feat/product-modules/phase-1` → pull request into `feat/product-modules-and-navigation`.

## Read first

Decisions D01, D02, D04, D06, D07 in `plans/product-modules-and-navigation/decisions/`. Code:

- `sdk/src/product/modules.ts` (17 module definitions), `sdk/src/types/product.ts` (`ProductModuleDefinition = AppModuleDefinition`)
- `sdk/src/settings-catalog.ts:46-72` (`PROJECTS_MODULE_CATALOG`, `resolveProjectsModules`) and `sdk/src/settings-catalog.test.ts`
- `sdk/src/types/modules.ts` (`projectModuleStateSchema`)
- `apps/api/src/modules/module-state/module-state.service.ts` (all 99 lines), `module-state.test.ts`, `module-state.routes.test.ts`
- `apps/api/src/http/session-auth.ts:124-138`
- `apps/api/src/providers/index.ts` (the `providers` facade), `sdk/src/types/providers.ts:205-280` (Billing `capabilities`, Time `enabled`)

## Requirements

### 1. Module definitions (`sdk/src/types/product.ts`, `sdk/src/product/modules.ts`)

```ts
export type ModuleTier = 'core' | 'standard' | 'advanced'
export interface ProductModuleDefinition extends AppModuleDefinition {
  readonly tier: ModuleTier
  readonly enabledByDefault: boolean
  readonly dependsOn?: readonly string[]
  readonly requiresCapabilities?: readonly string[]
  readonly entitledWith?: string
}
```

Add `tier` and `enabledByDefault: true` to every existing entry, with tiers from D02. Add four entries with `enabledByDefault: true` for now (Phase 3 switches them off):

```ts
fleet:     { key: 'fleet', label: 'Fleet', description: 'See machines, agent accounts and the launch queue.', tier: 'advanced', enabledByDefault: true, dependsOn: ['delivery'], entitledWith: 'delivery' },
aiUsage:   { key: 'ai-usage', label: 'AI usage', description: 'Track model usage, limits and reset times for agent accounts.', tier: 'advanced', enabledByDefault: true, dependsOn: ['delivery'], entitledWith: 'delivery' },
aiCatalog: { key: 'ai-catalog', label: 'AI catalog and routing', description: 'Browse AI providers, models and harnesses and set model routing.', tier: 'advanced', enabledByDefault: true, dependsOn: ['delivery'], entitledWith: 'delivery' },
code:      { key: 'code', label: 'Code', description: 'Show repository changes and pull requests on projects.', tier: 'advanced', enabledByDefault: true, dependsOn: ['integrations'], entitledWith: 'integrations' },
```

Set `dependsOn: ['customers']` on `deliveryLibrary` and `clientPortal`, and `requiresCapabilities: ['time']` on `timeTracking`. Keep `DELIVERY_MODULE_DEFINITION` consistent (it repeats `optional` and `enabledByDefault`; derive both from `PROJECTS_MODULES.delivery`).

Add `PROJECTS_MODULE_SETUP` entries for the four new keys in `sdk/src/module-setup.ts` (the catalog throws without them). Use `preferenceKeys: []`, `permission: 'settings.view'` and these `href`s: fleet `/fleet`, ai-usage `/fleet/usage`, ai-catalog `/runs/ai-catalog`, code `/settings/integrations`. Write two plain setup steps each.

### 2. Catalog (`sdk/src/settings-catalog.ts`)

- `optional: module.tier !== 'core'`, `enabledByDefault: module.enabledByDefault`, and copy `tier`, `dependsOn`, `requiresCapabilities` and `entitledWith` onto each catalog entry. Extend the catalog entry type (`sdk/src/shared/core/settings/types/module.ts` `ModuleDefinition`) with optional fields so other apps' catalogs still compile.
- Delete `resolveProjectsModules`. Add:

```ts
export type ModuleUnavailableReason =
  | 'not-entitled' | 'dependency-off' | 'capability-missing' | 'disabled'

export interface ResolvedModuleState {
  module: string
  tier: ModuleTier
  isEnabled: boolean          // override or default
  entitled: boolean           // own key, or entitledWith key
  effective: boolean
  reason: ModuleUnavailableReason | null
  dependsOn: readonly string[]
  requiresCapabilities: readonly string[]
}

export function resolveModuleStates(input: {
  entitled: readonly string[]
  overrides: readonly { module: string; isEnabled: boolean }[]
  capabilities: readonly string[]
}): ResolvedModuleState[]
```

Behaviour, evaluated in catalog order with dependencies resolved first (topological order; the catalog test rejects cycles):

| Condition, checked in this order | effective | reason |
| --- | --- | --- |
| not entitled by own key or `entitledWith` | false | `not-entitled` |
| any `dependsOn` module not effective | false | `dependency-off` |
| any `requiresCapabilities` key not in `capabilities` | false | `capability-missing` |
| override is `false`, or no override and `enabledByDefault` is false | false | `disabled` |
| otherwise | true | `null` |

A `core` module ignores a `false` override (it cannot be turned off) but still reports `not-entitled`. Remove the `documentation`/`software` special case from the catalog and the service; Phase 3 migrates the data.

### 3. Capability keys (`apps/api/src/providers/capabilities.ts`, new)

```ts
/** Flat provider capability keys used by module resolution (plan D06). */
export async function providerCapabilityKeys(): Promise<string[]>
```

Contributions: `identity`, `entitlements`, `flags`, `storage`, `work`, `runtimeFeatures`, `preferencePolicy` always; `billing` always plus `billing.<name>` for each `true` flag in `providers.billing.capabilities` when present; `time` only when `providers.time.enabled` is true. Synchronous today; keep it `async` so the registry plan can load descriptors.

### 4. API (`apps/api/src/modules/module-state/module-state.service.ts`)

- `listModuleStates(organizationId, entitledModules?)` calls `resolveModuleStates({ entitled, overrides: rows, capabilities: await providerCapabilityKeys() })` and maps each to `ProjectModuleState`, adding `tier`, `reason`, `dependsOn`, `requiresCapabilities`.
- `effectiveModules()` returns the keys of effective states.
- `updateModuleState()`: refuse `isEnabled: false` on a `core` module (`projects/module-required`, unchanged); refuse `isEnabled: true` when a dependency is not effective, with a new error `projects/module-dependency-off` (HTTP 409, message "Turn on {dependency} first.", `details: { module, dependsOn }`). Return the state from `listModuleStates` after the write instead of rebuilding it by hand (lines 82-98 today).
- `sdk/src/types/modules.ts`: add `tier`, `reason` (nullable enum), `dependsOn`, `requiresCapabilities` to `projectModuleStateSchema`.
- Register the new error code where `projects/module-required` is registered (`grep -rn "module-required" apps/api/src/http`).

### 5. Session guard

`apps/api/src/http/session-auth.ts` keeps its flow; it already calls `effectiveModules`. No other change.

## Constraints

- Defaults stay on. No migration in this phase.
- No new runtime dependency. No change to permissions.
- No compatibility alias for `resolveProjectsModules`. Its one web caller, `src/lib/auth/access-context.ts:81`, switches to D04 in this phase: `modules: active ? (states?.data?.data ?? []).filter((s) => s.effective).map((s) => s.module) : []`. The web never calls `resolveModuleStates` itself, because only the API knows the provider capabilities.

## Out of scope

- Navigation, tabs, page guards, search and shortcuts (Phase 2).
- Changing any default or writing a migration (Phase 3).
- The 876 repository (Phase 4).

## Verification

Write or update these tests and run only them:

| File | Cases |
| --- | --- |
| `sdk/src/settings-catalog.test.ts` | every module has `tier` and `enabledByDefault`; every `dependsOn` and `entitledWith` names a catalog key; no dependency cycle; the reason table above, one case per row; `fleet` entitled through `delivery`; a core module stays effective with a `false` override; `time-tracking` is `capability-missing` without `time` |
| `apps/api/src/providers/capabilities.test.ts` (new) | local providers give `time` and `billing`; time disabled drops `time`; a billing provider with `{ projections: true, externalBilling: false }` adds only `billing.projections` |
| `apps/api/src/modules/module-state/module-state.test.ts` | list returns `reason` and `tier`; enabling `fleet` while `delivery` is off returns `projects/module-dependency-off`; disabling `issues` returns `projects/module-required` |
| `apps/api/src/modules/module-state/module-state.routes.test.ts` | response shape includes the new fields |
| `src/lib/auth/access-context` tests (find with `grep -rl resolveAccessContext src --include=*.test.ts`) | modules come from `effective` states |

Commands: `pnpm --filter @876/projects exec vitest run src/settings-catalog.test.ts`, `pnpm --filter @876/projects-api exec vitest run src/providers/capabilities.test.ts src/modules/module-state`, `pnpm exec vitest run <web test files>`. Then `pnpm --filter @876/projects typecheck` (the SDK only; the API type check has 275 known errors, PROJ-866, so do not run it whole).

## Deliverables

- Pull request into `feat/product-modules-and-navigation` titled `feat(modules): Add module tiers, dependencies and one resolver`.
- Report at `plans/product-modules-and-navigation/reports/01-module-registry-and-resolution.md` in the report template (Summary, Changes, Changed files, Verification table, Deviations, Known limitations, Follow-up actions).
