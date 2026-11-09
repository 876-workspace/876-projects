# Phase 6a: Costly feature catalog, preferences and trigger utilities (SDK)

Size: S. Worker: Gemini (agy2). Parent: `briefs/06-routing-and-features.md`, section "Feature catalog and preferences (06a)". Depends on Phase 01 (accepted).

## Goal

The SDK lists the harness features 876 controls, exposes a policy and a personal preference for each, computes the effective setting, and can find and remove trigger words. Proven by the SDK tests below.

## Context

- `sdk/src/preferences/catalog.ts` (01b): `PREFERENCE_CATALOG`, `definePreference`, the `words` helper (private); `catalog.test.ts` asserts the exact ordered key list.
- `sdk/src/preferences/definitions.ts`: `preferenceDefinitions = PREFERENCE_CATALOG`.

## Scope

You may change only: `sdk/src/agent-features.ts` (new) and `sdk/src/agent-features.test.ts` (new), `sdk/src/preferences/catalog.ts` (append generated definitions), `sdk/src/preferences/catalog.test.ts`, `sdk/package.json` and `sdk/public-exports.json` (subpath `./agent-features`, following `./preferences`), and `apps/api/src/modules/preferences/preferences.service.test.ts` (catalog length assertion only).

## Steps

1. Create `sdk/src/agent-features.ts`:

```ts
export type FeaturePolicy = 'allow' | 'ask' | 'disable'
export type FeaturePersonal = 'inherit' | FeaturePolicy

export type AgentFeature = {
  key: string
  harness: string
  costClass: 'standard' | 'premium'
  label: string
  description: string
  defaultPolicy: FeaturePolicy
  /** Words that switch the feature on when they appear in a prompt. */
  triggerWords: readonly string[]
}

// Trigger words are assembled from fragments so no source file contains them.
export const AGENT_FEATURES: readonly AgentFeature[] = [
  {
    key: 'codex-goals',
    harness: 'codex',
    costClass: 'standard',
    label: 'Codex goals',
    description: 'Codex keeps working toward a goal across turns until it is met or blocked.',
    defaultPolicy: 'allow',
    triggerWords: [],
  },
  {
    key: 'claude-workflow',
    harness: 'claude-code',
    costClass: 'premium',
    label: 'Claude Code dynamic workflows',
    description: 'Claude Code runs a multi-agent workflow for a turn. Uses much more of your plan.',
    defaultPolicy: 'disable',
    triggerWords: ['ultra' + 'code'],
  },
  {
    key: 'claude-cloud-review',
    harness: 'claude-code',
    costClass: 'premium',
    label: 'Claude Code cloud review',
    description: 'A billed multi-agent code review in the cloud.',
    defaultPolicy: 'disable',
    triggerWords: [],
  },
]

const RANK: Record<FeaturePolicy, number> = { allow: 0, ask: 1, disable: 2 }

/** The more restrictive of the policy and the personal choice; inherit follows the policy. */
export function effectiveFeature(policy: FeaturePolicy, personal: FeaturePersonal): FeaturePolicy {
  if (personal === 'inherit') return policy
  return RANK[personal] > RANK[policy] ? personal : policy
}

export const featurePolicyKey = (key: string) => `agents.feature.${key}`
export const featurePersonalKey = (key: string) => `agents.feature.${key}.personal`

/** Trigger words found in text (case-insensitive, whole words). */
export function findTriggerWords(text: string): string[] {
  const found: string[] = []
  for (const feature of AGENT_FEATURES)
    for (const word of feature.triggerWords)
      if (new RegExp(`\\b${word}\\b`, 'i').test(text)) found.push(word)
  return found
}

/** Removes trigger words of features not in allowedFeatureKeys. */
export function removeTriggerWords(text: string, allowedFeatureKeys: readonly string[]): { text: string; removed: string[] } {
  let result = text
  const removed: string[] = []
  for (const feature of AGENT_FEATURES) {
    if (allowedFeatureKeys.includes(feature.key)) continue
    for (const word of feature.triggerWords) {
      const pattern = new RegExp(`\\b${word}\\b`, 'gi')
      if (pattern.test(result)) {
        removed.push(word)
        result = result.replace(new RegExp(`\\b${word}\\b`, 'gi'), '[removed]')
      }
    }
  }
  return { text: result, removed }
}
```

2. In `catalog.ts`, import `AGENT_FEATURES`, `featurePolicyKey` and `featurePersonalKey`, and append to `PREFERENCE_CATALOG` (after `liveView.include`), for each feature in order:

```ts
  ...AGENT_FEATURES.flatMap((feature) => [
    definePreference({
      key: featurePolicyKey(feature.key),
      group: 'delegation',
      label: feature.label,
      description: `${feature.description} Allow: agents may use it. Ask: agents ask first. Disable: agents never use it.`,
      scopes: ['organization', 'team', 'project'],
      schema: z.enum(['allow', 'ask', 'disable']),
      default: feature.defaultPolicy,
      enforced: true,
      agentVisible: true,
      agentLabel: feature.label.toLowerCase(),
      display: (value) => value,
    }),
    definePreference({
      key: featurePersonalKey(feature.key),
      group: 'delegation',
      label: `${feature.label} (personal)`,
      description: `Your own choice for ${feature.label}, within what your organization allows. Inherit: follow the organization.`,
      scopes: ['user'],
      schema: z.enum(['inherit', 'allow', 'ask', 'disable']),
      default: 'inherit',
      enforced: true,
      agentVisible: false,
    }),
  ]),
```

   The two description templates are user-facing; copy them exactly.
3. Update `catalog.test.ts`: the ordered key list now ends with `agents.feature.codex-goals, agents.feature.codex-goals.personal, agents.feature.claude-workflow, agents.feature.claude-workflow.personal, agents.feature.claude-cloud-review, agents.feature.claude-cloud-review.personal` (28 keys). Update the API catalog length assertion from 22 to 28.

## Tests to write (`agent-features.test.ts`)

1. `effectiveFeature`: `('allow','inherit')` → `allow`; `('allow','disable')` → `disable`; `('disable','allow')` → `disable`; `('ask','allow')` → `ask`.
2. `findTriggerWords` finds the workflow word in `'please use ' + 'ultra' + 'code' + ' now'`, and finds nothing in `'ultracoder'` (whole words only; build that string from fragments too).
3. `removeTriggerWords` replaces it with `[removed]` when `claude-workflow` is not allowed, and keeps it when allowed.
4. Feature keys are unique; every `harness` is a known harness key (`claude-code`, `codex`).

## Done when

- `pnpm --filter @876/projects exec vitest run src/agent-features.test.ts src/preferences` passes. Observed.
- `pnpm --filter @876/projects-api exec vitest run src/modules/preferences` passes. Observed.
- `grep -rn "ultr[a]code" sdk/src apps/api/src mcp/src cli/src` returns nothing. Observed.

## Not in this brief

Enforcement (06b). Prompts and goal verification (06c).

## Report

`plans/preferences-and-planning-records/reports/06a-feature-catalog-report.md`.
