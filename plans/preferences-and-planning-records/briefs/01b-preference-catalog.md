# Phase 1b: Preference definitions, catalog and resolver

Size: M. Worker: Gemini (agy2). Parent: `briefs/01-preference-registry.md`, sections "Scopes and resolution", "Definition metadata" and "Catalog". Depends on 01a (accepted).

## Goal

The SDK ships the full typed preference catalog with UI and agent metadata, the resolver handles personal (`user`) values and reports revision and enforcement, and the guidance resolve result can carry resolved preferences. Proven by the SDK tests below.

## Context

- `sdk/src/preferences/definitions.ts`: `PreferenceDefinition`, `definePreference`, `preferenceDefinitions` (currently `[]`), `findPreferenceDefinition`.
- `sdk/src/preferences/resolver.ts`: `PreferenceResolveContext { organizationId; projectId?; teamIds? }`, `resolvePreference(definition, overrides, context)`, `resolvePreferences`. Read the whole file (98 lines) before changing it.
- `sdk/src/preferences/resolver.test.ts`: existing tests. They must keep passing, apart from the edits below.
- `sdk/src/types/preferences.ts` after 01a: scope `user`, `resolvedPreferenceSchema` with `revision` and `enforced`, `preferenceValueSchema` with `revision`.
- `sdk/src/agent-configuration.ts` exports `type AgentFeatures` (keys `liveSessions`, `goals`, `cycles`, `timeTracking`, `captures`, `transcriptCapture`).
- `sdk/src/types/guidance.ts`: `guidanceResolveResultSchema` (around line 318).
- `sdk/src/guidance/resolver.ts`: `resolveGuidance()` builds `const result: GuidanceResolveResult = { compliance, required, recommended, optional, coreVersion, … warnings: [] }` (around line 92).

## Decisions that apply

- D01, D02 (quoted in the parent brief). The catalog is exactly the parent brief's table; do not add, remove or rename keys.

## Scope

You may change only:

- `sdk/src/preferences/definitions.ts`
- `sdk/src/preferences/catalog.ts` (new)
- `sdk/src/preferences/resolver.ts`
- `sdk/src/preferences/index.ts`
- `sdk/src/preferences/resolver.test.ts`
- `sdk/src/preferences/catalog.test.ts` (new)
- `sdk/src/types/guidance.ts` (only `guidanceResolveResultSchema`)
- `sdk/src/guidance/resolver.ts` (only the `result` literal in `resolveGuidance`)

## Steps

1. **Definition type.** Replace the `PreferenceDefinition` interface in `definitions.ts` with the following. Use method syntax for `display`; it is required for the catalog array to type-check.

```ts
import type { z } from 'zod'
import type { AgentFeatures } from '../agent-configuration.js'
import type { PreferenceScopeType } from '../types/preferences.js'

export type PreferenceGroup =
  'planning' | 'writing' | 'delegation' | 'usage' | 'live-view'

export interface PreferenceDefinition<S extends z.ZodType = z.ZodType> {
  key: string
  /** Help text for the settings UI. */
  description: string
  /** Scopes that may store a value for this preference. */
  scopes: readonly PreferenceScopeType[]
  schema: S
  default: z.infer<S>
  group: PreferenceGroup
  /** Label in the settings UI. */
  label: string
  /** True when the server enforces the value; false when it is advisory. */
  enforced: boolean
  /** Included in guidance_resolve preferences and the settings line. */
  agentVisible: boolean
  /** Label in the agent settings line; required when agentVisible. */
  agentLabel?: string
  /** Value text in the agent settings line; required when agentVisible. */
  display?(value: z.infer<S>): string
  /** The MCP drops this item from the settings line when the feature is off. */
  requiresFeature?: keyof AgentFeatures
}
```

Keep `definePreference` and `findPreferenceDefinition` unchanged. Replace the empty catalog line with:

```ts
import { PREFERENCE_CATALOG } from './catalog.js'

/** The typed preference catalog (plan §9.2). */
export const preferenceDefinitions: readonly PreferenceDefinition[] =
  PREFERENCE_CATALOG
```

Put the `import` at the top of the file with the other imports. `catalog.ts` imports `definePreference` from `definitions.ts`, so there is a circular import; it is safe because `catalog.ts` uses `definePreference` only inside its array initializer. If vitest reports `PREFERENCE_CATALOG` as undefined at import time, move `definePreference` into a new file `sdk/src/preferences/define.ts`, import it from there in both files, and re-export it from `definitions.ts`. Record what you did under "Decisions taken".

2. **Catalog.** Create `sdk/src/preferences/catalog.ts` with exactly this content. Every `description`, `label` and `agentLabel` string is agent- and user-facing text: do not change it.

```ts
import { z } from 'zod'
import { definePreference, type PreferenceDefinition } from './definitions.js'

const words = (value: string) => value.replaceAll('-', ' ')
const onOff = (value: boolean) => (value ? 'on' : 'off')

export const modelSelectorSchema = z
  .strictObject({
    harness: z.string().trim().min(1).max(100).optional(),
    model: z.string().trim().min(1).max(200).optional(),
    family: z.string().trim().min(1).max(200).optional(),
  })
  .refine((s) => Boolean(s.harness || s.model || s.family), {
    message: 'Name a harness, model or family.',
  })
export type ModelSelector = z.infer<typeof modelSelectorSchema>

export function formatModelSelector(selector: ModelSelector): string {
  return [selector.harness, selector.family ?? selector.model]
    .filter(Boolean)
    .join('/')
}
const selectors = (list: readonly ModelSelector[]) =>
  list.length ? list.map(formatModelSelector).join(', ') : 'none'

export const briefSizeSchema = z.enum(['small', 'medium', 'large'])
export type BriefSize = z.infer<typeof briefSizeSchema>

const detailLevel = z.enum(['adaptive', 'detailed', 'exhaustive'])
const workIntents = z.enum([
  'research',
  'planning',
  'implementation',
  'review',
  'verification',
  'documentation',
])
const repoFolder = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .refine((v) => !v.startsWith('/') && !v.split('/').includes('..'), {
    message: 'Use a path inside the repository.',
  })

export const PREFERENCE_CATALOG: readonly PreferenceDefinition[] = [
  definePreference({
    key: 'planning.repoStorage',
    group: 'planning',
    label: 'Plans in the repository',
    description:
      'Whether agents may write plans, briefs, decisions and reports into the repository. Ask: agents ask first. During work: allowed on the work branch, removed later in a separate pull request. Permanent: kept in the repository. Never: only in 876.',
    scopes: ['organization', 'team', 'project'],
    schema: z.enum(['ask', 'during-work', 'permanent', 'never']),
    default: 'ask',
    enforced: true,
    agentVisible: true,
    agentLabel: 'plans in repo',
    display: words,
  }),
  definePreference({
    key: 'planning.repoFolder',
    group: 'planning',
    label: 'Planning folder',
    description:
      'Folder for planning files when they are kept in the repository. Each delivery gets its own subfolder.',
    scopes: ['organization', 'team', 'project'],
    schema: repoFolder,
    default: 'plans',
    enforced: false,
    agentVisible: false,
  }),
  definePreference({
    key: 'planning.recordsIn876',
    group: 'planning',
    label: 'Plans and briefs in 876',
    description:
      'Whether agents record plans, briefs, decisions and reports in 876 Projects.',
    scopes: ['organization', 'team', 'project'],
    schema: z.enum(['always', 'when-reachable', 'never']),
    default: 'when-reachable',
    enforced: false,
    agentVisible: true,
    agentLabel: 'records in 876',
    display: words,
  }),
  definePreference({
    key: 'planning.phaseNumbering',
    group: 'planning',
    label: 'Phase numbering',
    description:
      'How planning files are numbered: 01, 02 (numeric) or A, B (alphabetic).',
    scopes: ['organization', 'team', 'project'],
    schema: z.enum(['numeric', 'alphabetic']),
    default: 'numeric',
    enforced: false,
    agentVisible: false,
  }),
  definePreference({
    key: 'planning.useGoals',
    group: 'planning',
    label: 'Use Goals',
    description: 'Whether agents group Issues under Goals in this project.',
    scopes: ['organization', 'team', 'project'],
    schema: z.boolean(),
    default: true,
    enforced: false,
    agentVisible: true,
    agentLabel: 'goals',
    display: onOff,
    requiresFeature: 'goals',
  }),
  definePreference({
    key: 'planning.useCycles',
    group: 'planning',
    label: 'Use Cycles',
    description: 'Whether agents schedule work into Cycles in this project.',
    scopes: ['organization', 'team', 'project'],
    schema: z.boolean(),
    default: true,
    enforced: false,
    agentVisible: true,
    agentLabel: 'cycles',
    display: onOff,
    requiresFeature: 'cycles',
  }),
  definePreference({
    key: 'planning.useMilestones',
    group: 'planning',
    label: 'Use milestones',
    description: 'Whether agents use milestones in this project.',
    scopes: ['organization', 'team', 'project'],
    schema: z.boolean(),
    default: false,
    enforced: false,
    agentVisible: true,
    agentLabel: 'milestones',
    display: onOff,
  }),
  definePreference({
    key: 'writing.style',
    group: 'writing',
    label: 'Writing style',
    description:
      'How agents write titles, descriptions, plans and docs. Model discretion: the agent writes naturally within the required structure. Custom: follow the writing-style guidance.',
    scopes: ['organization', 'team', 'project', 'user'],
    schema: z.enum(['model-discretion', 'concise', 'detailed', 'custom']),
    default: 'model-discretion',
    enforced: false,
    agentVisible: true,
    agentLabel: 'writing',
    display: words,
  }),
  definePreference({
    key: 'plans.detailLevel',
    group: 'writing',
    label: 'Plan detail',
    description: 'How much detail plans carry.',
    scopes: ['organization', 'team', 'project'],
    schema: detailLevel,
    default: 'detailed',
    enforced: false,
    agentVisible: true,
    agentLabel: 'plans',
    display: words,
  }),
  definePreference({
    key: 'briefs.detailLevel',
    group: 'writing',
    label: 'Brief detail',
    description:
      'How much detail worker briefs carry. Small briefs are always exhaustive.',
    scopes: ['organization', 'team', 'project'],
    schema: detailLevel,
    default: 'detailed',
    enforced: false,
    agentVisible: true,
    agentLabel: 'briefs',
    display: words,
  }),
  definePreference({
    key: 'briefs.requireGoal',
    group: 'writing',
    label: 'Briefs start with a one-sentence objective',
    description:
      'Every implementation brief starts with a one-sentence objective section.',
    scopes: ['organization', 'team', 'project'],
    schema: z.boolean(),
    default: true,
    enforced: false,
    agentVisible: false,
  }),
  definePreference({
    key: 'reports.style',
    group: 'writing',
    label: 'Report structure',
    description:
      'Adaptive: the agent chooses headings; the required information must be present. Structured: use the suggested headings. Strict: use exactly the configured headings.',
    scopes: ['organization', 'team', 'project'],
    schema: z.enum(['adaptive', 'structured', 'strict']),
    default: 'adaptive',
    enforced: false,
    agentVisible: true,
    agentLabel: 'reports',
    display: words,
  }),
  definePreference({
    key: 'delegation.models.allowed',
    group: 'delegation',
    label: 'Models allowed',
    description:
      'Models that may work on this project. Empty means every model. A denied model is never used, even when allowed.',
    scopes: ['organization', 'team', 'project'],
    schema: z.array(modelSelectorSchema).max(50),
    default: [],
    enforced: true,
    agentVisible: true,
    agentLabel: 'models allowed',
    display: (list) => (list.length ? selectors(list) : 'all'),
  }),
  definePreference({
    key: 'delegation.models.denied',
    group: 'delegation',
    label: 'Models denied',
    description: 'Models that never work on this project.',
    scopes: ['organization', 'team', 'project'],
    schema: z.array(modelSelectorSchema).max(50),
    default: [],
    enforced: true,
    agentVisible: true,
    agentLabel: 'models denied',
    display: selectors,
  }),
  definePreference({
    key: 'delegation.briefSizeLimits',
    group: 'delegation',
    label: 'Largest brief per model',
    description:
      'The largest brief size each model may take. Models not listed take any size.',
    scopes: ['organization', 'team', 'project'],
    schema: z
      .array(
        z.strictObject({
          selector: modelSelectorSchema,
          maxSize: briefSizeSchema,
        })
      )
      .max(50),
    default: [{ selector: { family: 'gemini-3.8-flash' }, maxSize: 'small' }],
    enforced: true,
    agentVisible: false,
  }),
  definePreference({
    key: 'delegation.maxDepth',
    group: 'delegation',
    label: 'Delegation depth',
    description: 'How many levels of workers may delegate further.',
    scopes: ['organization', 'team', 'project'],
    schema: z.number().int().min(1).max(5),
    default: 2,
    enforced: true,
    agentVisible: false,
  }),
  definePreference({
    key: 'delegation.maxConcurrentWorkers',
    group: 'delegation',
    label: 'Workers at once',
    description:
      'How many workers 876 runs at the same time for one orchestrator.',
    scopes: ['organization', 'team', 'project'],
    schema: z.number().int().min(1).max(20),
    default: 3,
    enforced: true,
    agentVisible: false,
  }),
  definePreference({
    key: 'delegation.autoFallback',
    group: 'delegation',
    label: 'Automatic fallback',
    description:
      'When a model route hits its quota during a delegation without an explicit target, try the next healthy route once, or never.',
    scopes: ['organization', 'team', 'project'],
    schema: z.enum(['once', 'never']),
    default: 'once',
    enforced: true,
    agentVisible: false,
  }),
  definePreference({
    key: 'usage.tracking',
    group: 'usage',
    label: 'Usage tracking',
    description:
      'Whether 876 reads token usage from agent session history. Off means no usage is recorded or shown.',
    scopes: ['organization', 'project', 'user'],
    schema: z.enum(['on', 'off']),
    default: 'on',
    enforced: true,
    agentVisible: false,
  }),
  definePreference({
    key: 'usage.caution',
    group: 'usage',
    label: 'Usage caution',
    description:
      'Careful: fewer parallel workers, cheaper routes first, no automatic fallback onto paid API routes.',
    scopes: ['organization', 'project', 'user'],
    schema: z.enum(['normal', 'careful']),
    default: 'normal',
    enforced: false,
    agentVisible: true,
    agentLabel: 'usage',
    display: words,
  }),
  definePreference({
    key: 'usage.budget',
    group: 'usage',
    label: 'Usage budget',
    description:
      'A monthly budget for estimated usage. Estimates use public model prices and are not a bill.',
    scopes: ['organization', 'team', 'project'],
    schema: z
      .strictObject({
        period: z.literal('month'),
        amount: z.number().positive(),
        currency: z.string().regex(/^[A-Z]{3}$/),
        warnAtPercent: z.array(z.number().int().min(1).max(100)).max(5),
        mode: z.enum(['warn', 'block-delegation']),
      })
      .nullable(),
    default: null,
    enforced: true,
    agentVisible: false,
  }),
  definePreference({
    key: 'liveView.include',
    group: 'live-view',
    label: 'Live view shows',
    description: 'Which kinds of agent sessions the live view shows.',
    scopes: ['organization', 'project', 'user'],
    schema: z.array(workIntents).min(1),
    default: [
      'research',
      'planning',
      'implementation',
      'review',
      'verification',
      'documentation',
    ],
    enforced: false,
    agentVisible: false,
  }),
]
```

3. **Index.** In `sdk/src/preferences/index.ts`, add `export * from './catalog.js'`.

4. **Resolver.** In `resolver.ts`:
   - Add `userId?: string | undefined` to `PreferenceResolveContext`, with the comment `/** Personal values apply only to this user. */`.
   - In the loop over `overrides`, add the `user` branch **before** the final project branch:

```ts
    } else if (row.scopeType === 'user') {
      if (!context.userId || row.scopeId !== context.userId) continue
```

     The resulting chain reads organization → team → user → project (the last `else` handles project). Keep the existing comment lines.

- `Override` (`Pick<PreferenceValue, …>`) adds `'revision'` to the picked keys.
- Both `return` statements add `enforced: definition.enforced`. The default return adds `revision: null`, and the winner return adds `revision: winner.revision`.
- Nothing else changes. Narrowest-wins and lock logic use `PREFERENCE_SCOPE_RANK`, which already ranks `user` highest after 01a.

5. **Guidance result.** In `sdk/src/types/guidance.ts`, inside `guidanceResolveResultSchema`'s object, add after `warnings`:

```ts
    /** Agent-visible settings for the resolved project (plan §9). */
    preferences: z.array(resolvedPreferenceSchema).default([]),
```

Import `resolvedPreferenceSchema` from `./preferences.js`. In `sdk/src/guidance/resolver.ts`, add `preferences: [],` to the `result` literal in `resolveGuidance` after `warnings: [],`.

## Tests to write

- `resolver.test.ts`:
  - The existing `row()` helper gains a `revision` field (default `1`) and accepts `'user'` as scope type.
  - Add `userId: 'u1'` to `ctx`.
  - Update existing expectations to include `revision` and `enforced` (the test definitions use `enforced: false`; add the metadata fields `group: 'planning'`, `label: 'Test'`, `agentVisible: false` to each test definition).
  - New cases:
    1. A user row for `u1` beats a project row.
    2. A user row for `u2` is ignored.
    3. With no `userId` in context, user rows are ignored.
    4. A locked organization row beats a user row, and `lockedBy` is `'organization'`.
    5. `revision` is the winner's revision, or null for the default.
- `catalog.test.ts`:
  1. Keys are unique.
  2. Every `default` parses with its `schema`.
  3. Every `agentVisible` definition has `agentLabel` and `display`, and `display(default)` returns a non-empty string.
  4. Keys equal this exact ordered list: `planning.repoStorage, planning.repoFolder, planning.recordsIn876, planning.phaseNumbering, planning.useGoals, planning.useCycles, planning.useMilestones, writing.style, plans.detailLevel, briefs.detailLevel, briefs.requireGoal, reports.style, delegation.models.allowed, delegation.models.denied, delegation.briefSizeLimits, delegation.maxDepth, delegation.maxConcurrentWorkers, delegation.autoFallback, usage.tracking, usage.caution, usage.budget, liveView.include`.
  5. `modelSelectorSchema` rejects `{}`.
  6. `planning.repoFolder` rejects `/abs` and `a/../b`.
  7. No `description`, `label` or `agentLabel` contains the words `ultracode` or `ultrathink`.

## Done when

- `pnpm --filter @876/projects exec vitest run src/preferences src/types/preferences.test.ts src/guidance/resolver.test.ts` passes. Observed.
- `grep -n "preferences: \[\]" sdk/src/guidance/resolver.ts` shows the new literal field.
- Only files in Scope changed.

## Not in this brief

API service and routes (01c). MCP (01d). Enforcing delegation and usage keys (later phases).

## Report

`plans/preferences-and-planning-records/reports/01b-preference-catalog-report.md`.
