# Module catalog carries tier, default, dependencies and required capabilities

Status: accepted (proposed by the orchestrator; owner approved planning 2026-12-15)

## Context

`PROJECTS_MODULE_CATALOG` entries have `key`, `label`, `description`, `optional`, `enabledByDefault` (always `true`), `setup` and `preferences`. Nothing records which modules depend on others, which need a provider capability, or which are advanced. The only dependency today is a hard-coded special case: `documentation` follows the legacy `software` override (`sdk/src/settings-catalog.ts:69`).

## Decision

`ProductModuleDefinition` (`sdk/src/types/product.ts`) gains these fields, declared in `sdk/src/product/modules.ts` for every module:

```ts
export type ModuleTier = 'core' | 'standard' | 'advanced'
export interface ProductModuleDefinition extends AppModuleDefinition {
  readonly tier: ModuleTier                       // core = cannot be turned off
  readonly enabledByDefault: boolean               // default for an organization with no override
  readonly dependsOn?: readonly string[]           // module keys that must be effective
  readonly requiresCapabilities?: readonly string[] // provider capability keys (D06)
  readonly entitledWith?: string                   // parent module whose entitlement covers this one (D02)
}
```

`optional` in the catalog becomes `tier !== 'core'`. The `documentation`/`software` special case is deleted; the legacy `software` override row is removed by the Phase 3 migration.

## Rationale

The module registry is the one place that says what a module needs. Navigation, settings and API guards read it instead of each encoding exceptions.

## Alternatives considered

- A separate dependency map beside the catalog: two places to update for one module.
- Keep everything on and hide by role: hides by person, not by organization, and leaves new organizations with the full surface.

## Consequences

Every module definition must state `tier` and `enabledByDefault`; a test fails when one is missing or when `dependsOn` names an unknown key or forms a cycle.
