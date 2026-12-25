export type DetectedPlan = {
  label: string
  source:
    | 'claude-profile'
    | 'codex-rollout'
    | 'agy-quota'
    | 'vercel-gateway'
    | 'grok-billing'
}

const CLAUDE_PLAN_BY_ORG_TYPE: Record<string, string> = {
  claude_pro: 'pro',
  claude_ultra: 'ultra',
  claude_team: 'team',
  claude_enterprise: 'enterprise',
  claude_free: 'free',
}

const CODEX_PLAN_BY_TYPE: Record<string, string> = {
  plus: 'plus',
  pro: 'pro',
  pro_200: 'pro-200',
  pro200: 'pro-200',
  'pro-200': 'pro-200',
  pro_500: 'pro-500',
  pro500: 'pro-500',
  'pro-500': 'pro-500',
  pro_100: 'pro-100',
  pro100: 'pro-100',
  'pro-100': 'pro-100',
  go: 'go',
  business: 'business',
  team: 'business',
  free: 'free',
}

const AGY_TIER_SET = new Set(['free', 'pro', 'ultra'])

const KNOWN_PLAN_LABELS = new Set([
  'free',
  'go',
  'plus',
  'pro',
  'pro-100',
  'pro-200',
  'pro-500',
  'max',
  'ultra',
  'team',
  'business',
  'enterprise',
])

const DETECTED_PLAN_SOURCES = new Set<DetectedPlan['source']>([
  'claude-profile',
  'codex-rollout',
  'agy-quota',
  'vercel-gateway',
  'grok-billing',
])

/** A Grok tier such as `SuperGrok`, shown as the provider spells it. */
const GROK_PLAN_RE = /^[A-Za-z][A-Za-z0-9]{0,40}$/

export function isKnownPlanLabel(value: unknown): value is string {
  return typeof value === 'string' && KNOWN_PLAN_LABELS.has(value)
}

export function isDetectedPlanSource(
  value: unknown
): value is DetectedPlan['source'] {
  return (
    typeof value === 'string' &&
    DETECTED_PLAN_SOURCES.has(value as DetectedPlan['source'])
  )
}

export function normalizeClaudePlan(input: {
  organizationType?: unknown
  rateLimitTier?: unknown
}): string | null {
  if (typeof input.organizationType !== 'string') return null
  const orgType = input.organizationType.trim().toLowerCase()
  if (!orgType) return null
  if (orgType === 'claude_max') {
    const tier =
      typeof input.rateLimitTier === 'string'
        ? input.rateLimitTier.trim().toLowerCase()
        : ''
    return tier.includes('20x') ? 'ultra' : 'max'
  }
  return CLAUDE_PLAN_BY_ORG_TYPE[orgType] ?? null
}

export function normalizeCodexPlan(planType: unknown): string | null {
  if (typeof planType !== 'string') return null
  const normalized = planType.trim().toLowerCase()
  return CODEX_PLAN_BY_TYPE[normalized] ?? null
}

export function normalizeAgyTier(tier: unknown): string | null {
  if (typeof tier !== 'string') return null
  const normalized = tier.trim().toLowerCase()
  return AGY_TIER_SET.has(normalized) ? normalized : null
}

export function normalizeGrokPlan(tier: unknown): string | null {
  if (typeof tier !== 'string') return null
  const label = tier.trim()
  return GROK_PLAN_RE.test(label) ? label : null
}

/** A plan label this source is allowed to store. Grok keeps the tier spelling. */
export function isStorablePlan(plan: {
  label: unknown
  source: unknown
}): boolean {
  if (!isDetectedPlanSource(plan.source)) return false
  if (plan.source === 'grok-billing')
    return normalizeGrokPlan(plan.label) === plan.label
  return isKnownPlanLabel(plan.label)
}
