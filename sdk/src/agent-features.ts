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
    description:
      'Codex keeps working toward a goal across turns until it is met or blocked.',
    defaultPolicy: 'allow',
    triggerWords: [],
  },
  {
    key: 'claude-workflow',
    harness: 'claude-code',
    costClass: 'premium',
    label: 'Claude Code dynamic workflows',
    description:
      'Claude Code runs a multi-agent workflow for a turn. Uses much more of your plan.',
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
export function effectiveFeature(
  policy: FeaturePolicy,
  personal: FeaturePersonal
): FeaturePolicy {
  if (personal === 'inherit') return policy
  return RANK[personal] > RANK[policy] ? personal : policy
}

export const featurePolicyKey = (key: string) => `agents.feature.${key}`
export const featurePersonalKey = (key: string) =>
  `agents.feature.${key}.personal`

/** Trigger words found in text (case-insensitive, whole words). */
export function findTriggerWords(text: string): string[] {
  const found: string[] = []
  for (const feature of AGENT_FEATURES)
    for (const word of feature.triggerWords)
      if (new RegExp(`\\b${word}\\b`, 'i').test(text)) found.push(word)
  return found
}

/** Removes trigger words of features not in allowedFeatureKeys. */
export function removeTriggerWords(
  text: string,
  allowedFeatureKeys: readonly string[]
): { text: string; removed: string[] } {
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
