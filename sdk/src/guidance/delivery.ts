import { z } from 'zod'
import {
  agentFeaturesSchema,
  type AgentFeatures,
} from '../agent-configuration.js'
import type { GuidanceResolveResult } from '../types/guidance.js'

export const GUIDANCE_CARD_SLUGS = {
  whereWorkGoes: 'projects/cards/where-work-goes',
  delegation: 'projects/cards/delegation',
  finish: 'projects/cards/finish',
  planning: 'projects/cards/planning',
} as const

export const guidanceDeliveryTriggerSchema = z.enum([
  'issue-created',
  'issue-commented',
  'session-started-orchestrator',
  'session-ended',
  'delegation-started',
])
export type GuidanceDeliveryTrigger = z.infer<
  typeof guidanceDeliveryTriggerSchema
>

/** Cards eligible for a trigger, in priority order; one card per tool result. */
export const TRIGGER_CARDS: Readonly<
  Record<GuidanceDeliveryTrigger, readonly string[]>
> = {
  'issue-created': [
    GUIDANCE_CARD_SLUGS.whereWorkGoes,
    GUIDANCE_CARD_SLUGS.planning,
  ],
  'issue-commented': [GUIDANCE_CARD_SLUGS.whereWorkGoes],
  'session-started-orchestrator': [GUIDANCE_CARD_SLUGS.delegation],
  'session-ended': [GUIDANCE_CARD_SLUGS.finish],
  'delegation-started': [GUIDANCE_CARD_SLUGS.delegation],
}

/** Feature that must be enabled for a whole card; null means rule-level filtering only. */
export const CARD_FEATURES: Readonly<
  Record<string, keyof AgentFeatures | null>
> = {
  [GUIDANCE_CARD_SLUGS.whereWorkGoes]: null,
  [GUIDANCE_CARD_SLUGS.delegation]: 'liveSessions',
  [GUIDANCE_CARD_SLUGS.finish]: 'liveSessions',
  [GUIDANCE_CARD_SLUGS.planning]: 'goals',
}

const featureWords: Record<keyof AgentFeatures, RegExp> = {
  liveSessions:
    /\b(?:sessions?|presence|session_start|session_update|session_end|sessions_list)\b/i,
  goals: /\bgoals?\b/i,
  cycles: /\bcycles?\b/i,
  timeTracking: /\b(?:time tracking|time entries|timesheets?)\b/i,
  captures: /\bcaptures?\b/i,
  transcriptCapture: /\b(?:transcripts?|traces?|session[- ]logs?)\b/i,
}

export function mentionsDisabledFeature(text: string, features: AgentFeatures) {
  return (Object.keys(featureWords) as (keyof AgentFeatures)[]).some(
    (feature) => !features[feature] && featureWords[feature].test(text)
  )
}

export function filterFeatureInstructions(
  text: string,
  features: AgentFeatures
) {
  if (!mentionsDisabledFeature(text, features)) return text
  return text
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => !mentionsDisabledFeature(sentence, features))
    .join(' ')
}

/** Kinds that describe documents, harnesses or models, not 876 features: never text-filtered. */
export const FEATURE_FILTER_EXEMPT_KINDS: readonly string[] = [
  'template',
  'harness-guide',
  'model-guide',
]
export function featureFilterApplies(kind: string): boolean {
  return !FEATURE_FILTER_EXEMPT_KINDS.includes(kind)
}

export const guidanceDeliveredCardSchema = z.object({
  slug: z.string(),
  revisionId: z.string(),
  digest: z.string(),
  summary: z.string(),
  rules: z.array(z.string()),
})
export type GuidanceDeliveredCard = z.infer<typeof guidanceDeliveredCardSchema>

export const guidanceDeliverInputSchema = z
  .object({
    sessionId: z.string().min(1),
    trigger: guidanceDeliveryTriggerSchema,
    issueId: z.string().optional(),
    features: agentFeaturesSchema,
    role: z.string().optional(),
    harnessKey: z.string().optional(),
    channel: z.enum(['stable', 'canary']).default('stable'),
  })
  .strict()
export type GuidanceDeliverInput = z.infer<typeof guidanceDeliverInputSchema>

export const guidanceDeliverResultSchema = z.object({
  card: guidanceDeliveredCardSchema.nullable(),
})

/** Apply org features to a card; null when the card no longer applies. */
export function applyCardFeatures(
  slug: string,
  card: { summary: string; rules: string[] },
  features: AgentFeatures
): { summary: string; rules: string[] } | null {
  const feature = CARD_FEATURES[slug]
  if (feature && !features[feature]) return null
  const summary = filterFeatureInstructions(card.summary, features)
  if (!summary) return null
  const rules = card.rules
    .map((rule) => filterFeatureInstructions(rule, features))
    .filter(Boolean)
  return { summary, rules }
}

/** Short text line for the tool result (cards are at most 120 words). */
export function cardText(card: { summary: string; rules: string[] }) {
  return [card.summary, ...card.rules].join(' ')
}

export function selectDeliverableCards(
  resolved: GuidanceResolveResult,
  trigger: GuidanceDeliveryTrigger
) {
  const all = [
    ...resolved.required,
    ...resolved.recommended,
    ...resolved.optional,
  ]
  return TRIGGER_CARDS[trigger].flatMap((slug) => {
    const found = all.find((g) => g.slug === slug)
    return found ? [found] : []
  })
}
