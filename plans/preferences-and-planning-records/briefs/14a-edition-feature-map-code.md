# Phase 14a: Edition feature map in the SDK, with drift tests

Size: S. Worker: Gemini (agy2). Parent: `briefs/14-edition-feature-map.md`. Depends on 02a (accepted).

## Goal

`EDITION_FEATURES` in `sdk/src/product/editions.ts` mirrors `docs/architecture/editions-feature-map.md` row for row. Tests fail if the doc and the code differ, if a capability gate names a field that does not exist, or if Community turns on a Cloud-only capability.

## Context

- Read the whole table in `docs/architecture/editions-feature-map.md` §Features. Each row: key, availability (`shared`, `cloud-only`, `community-only`), gate, owner, summary. The gate column forms are:
  - `none`
  - `module <key>`
  - `capability <field>`
  - `provider <name>=<value>` (for example `provider \`identity=876\``)
  - `provider \`identity=local\` with OIDC settings`
  - `none (hosted \`guidanceSources\` entry)`
- `sdk/src/delivery-capabilities.ts`: `runtimeCapabilitiesSchema`.
- `apps/api/src/providers/runtime-features/local.ts`: `runtimeFeaturesLocal`.

## Scope

You may change only: `sdk/src/product/editions.ts` (new), `sdk/src/product/editions.test.ts` (new), `apps/api/src/providers/runtime-features/local.test.ts` (new, or the existing provider test), `sdk/src/index.ts` (one export line, following how `product/modules` is exported; check first), and `docs/architecture/editions-feature-map.md` **only** if you find a row that cannot be expressed in the gate shape below (then stop and report instead of editing).

## Steps

1. Create `editions.ts`:

```ts
import type { RuntimeCapabilities } from '../delivery-capabilities.js'

export type EditionAvailability = 'shared' | 'community-only' | 'cloud-only'

export type EditionGate =
  | { kind: 'none'; note?: string }
  | { kind: 'module'; module: string }
  | { kind: 'capability'; capability: Exclude<keyof RuntimeCapabilities, 'traceRetentionDays'> }
  | { kind: 'provider'; provider: string; value: string; note?: string }

export type EditionFeature = {
  key: string
  availability: EditionAvailability
  gate: EditionGate
  owner: string
  summary: string
}

/** Single source for edition placement (D18). Keep equal to docs/architecture/editions-feature-map.md. */
export const EDITION_FEATURES: readonly EditionFeature[] = [
  // one entry per doc row, in doc order; copy key, owner and summary text exactly
]

/** The doc's gate column text for a gate. */
export function formatEditionGate(gate: EditionGate): string { /* see step 2 */ }
```

   Fill `EDITION_FEATURES` with one entry per doc row, copying `owner` and `summary` exactly as the doc cell text, without the surrounding backticks of code spans. Gate mapping:
   - `none` → `{ kind: 'none' }`
   - `none (hosted \`guidanceSources\` entry)` → `{ kind: 'none', note: 'hosted guidanceSources entry' }`
   - `module \`x\`` → `{ kind: 'module', module: 'x' }`
   - `capability \`x\`` → `{ kind: 'capability', capability: 'x' }`
   - `provider \`identity=876\`` → `{ kind: 'provider', provider: 'identity', value: '876' }`
   - `provider \`identity=local\` with OIDC settings` → `{ kind: 'provider', provider: 'identity', value: 'local', note: 'with OIDC settings' }`
2. `formatEditionGate` returns the doc's text **without backticks**:
   - `none`, or `none (hosted guidanceSources entry)`
   - `module x`
   - `capability x`
   - `provider identity=876`, or `provider identity=local with OIDC settings`
3. **Doc test** (`editions.test.ts`): read `../../../docs/architecture/editions-feature-map.md` relative to the test file (use `fileURLToPath(new URL(…, import.meta.url))`). Take the table under `## Features`, skip the header and separator, split each row on `|`, trim the cells, and strip backticks. Assert that the rows equal `EDITION_FEATURES.map((f) => [f.key, f.availability, formatEditionGate(f.gate), f.owner, f.summary])` in order. If the doc cell for owner contains extra prose such as "Community code still present until editions Phase 12", the typed `owner` must contain the same full text.
4. **Capability tests** (in `editions.test.ts`):
   - Every `capability` gate names a key of `runtimeCapabilitiesSchema.shape`.
   - Every cloud-only feature has a gate other than `none`, except entries with a `note`.
   - `key` values are unique.
5. **Community capability test** (`apps/api/src/providers/runtime-features/local.test.ts`): for every `EDITION_FEATURES` entry with `availability: 'cloud-only'` and a `capability` gate, `(await runtimeFeaturesLocal.getCapabilities('org'))[capability] === false`.

## Done when

- `pnpm --filter @876/projects exec vitest run src/product/editions.test.ts` passes. Observed.
- `pnpm --filter @876/projects-api exec vitest run src/providers/runtime-features` passes. Observed.

## Not in this brief

Module catalog checks (after editions Phase 12). Monorepo changes.

## Report

`plans/preferences-and-planning-records/reports/14a-edition-feature-map-code-report.md`.
