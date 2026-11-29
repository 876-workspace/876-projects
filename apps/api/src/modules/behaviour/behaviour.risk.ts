import type {
  BehaviourCategory,
  KnowledgeRisk,
} from '@876/projects/contracts'

/**
 * Risk ranks for BehaviourChange and SoftwareStatement.
 * Higher number = riskier; an agent can raise risk but never lower it below
 * the server-computed floor.
 */
export const RISK_RANK: Record<KnowledgeRisk, number> = {
  low: 0,
  medium: 1,
  high: 2,
  critical: 3,
}

export const ALWAYS_FOR_REVIEW_DOMAINS = [
  'money',
  'tax',
  'security',
  'tenancy',
  'permissions',
  'deletion',
  'customer-visible',
] as const

export type AlwaysForReviewDomain = (typeof ALWAYS_FOR_REVIEW_DOMAINS)[number]
export type AlwaysForReviewReason =
  | AlwaysForReviewDomain
  | 'statement-risk'
  | 'entity-high-risk-statement'
  | 'unlinked-change'

export function parseRisk(value: string | null | undefined): KnowledgeRisk {
  if (
    value === 'low' ||
    value === 'medium' ||
    value === 'high' ||
    value === 'critical'
  ) {
    return value
  }
  return 'low'
}

export function maxRisk(...risks: Array<KnowledgeRisk | null | undefined>): KnowledgeRisk {
  let highest: KnowledgeRisk = 'low'
  for (const candidate of risks) {
    if (!candidate) continue
    if (RISK_RANK[candidate] > RISK_RANK[highest]) highest = candidate
  }
  return highest
}

/**
 * Domain matchers for "always for review" (D12 & Brief 08 item 2):
 * money, tax, security, tenancy, permissions, deletion, customer-visible.
 * Uses segment/word boundaries so internal helpers (e.g. cache, logger)
 * do not false-positive.
 */
const DOMAIN_PATTERNS: ReadonlyArray<{
  domain: AlwaysForReviewDomain
  pattern: RegExp
}> = [
  {
    domain: 'money',
    pattern:
      /(?:^|[^a-z0-9])(money|invoices?|invoicing|billing|payments?|prices?|pricing|fees?|late[-_ ]?fees?|refunds?|credit[-_ ]?notes?|ledgers?|payouts?|currenc(?:y|ies)|finance|financial|budgets?|rates?|subscriptions?|charges?|discounts?|proration|dunning|payroll|quotes?)(?:[^a-z0-9]|$)/i,
  },
  {
    domain: 'tax',
    pattern:
      /(?:^|[^a-z0-9])(tax(?:es|ation)?|vat|gst|gct|withholding|dut(?:y|ies))(?:[^a-z0-9]|$)/i,
  },
  {
    domain: 'security',
    pattern:
      /(?:^|[^a-z0-9])(auth|authn|authentication|oauth2?|oidc|sso|saml|login|logout|sign[-_ ]?in|sign[-_ ]?out|sign[-_ ]?up|passkeys?|mfa|2fa|sessions?|tokens?|secrets?|vaults?|credentials?|kms|crypto|encrypt(?:ion)?|security|csrf|cors|webhook[-_ ]?signatures?|passwords?)(?:[^a-z0-9]|$)/i,
  },
  {
    domain: 'tenancy',
    pattern:
      /(?:^|[^a-z0-9])(tenants?|tenancy|multi[-_ ]?tenant|org(?:anization)?[-_ ]?isolation|tenant[-_ ]?isolation|workspace[-_ ]?isolation|cross[-_ ]?tenant)(?:[^a-z0-9]|$)/i,
  },
  {
    domain: 'permissions',
    pattern:
      /(?:^|[^a-z0-9])(permissions?|roles?|rbac|acl|access[-_ ]?control|authoriz(?:e|ation)|guards?|entitlements?|visibility|private[-_ ]?projects?|project[-_ ]?access|team[-_ ]?access|invitations?|memberships?)(?:[^a-z0-9]|$)/i,
  },
  {
    domain: 'deletion',
    pattern:
      /(?:^|[^a-z0-9])(delet(?:e|ed|es|ing|ion)|purg(?:e|ed|ing)|destroy(?:ed|ing)?|eras(?:e|ed|ure)|gdpr|retention|wip(?:e|ed|ing)|revok(?:e|ed|ing|ation)|hard[-_ ]?delete|soft[-_ ]?delete)(?:[^a-z0-9]|$)/i,
  },
  {
    domain: 'customer-visible',
    pattern:
      /(?:^|[^a-z0-9])(customers?|client[-_ ]?portal|portal|public[-_ ]?changelog|checkout|receipts?|emails?|sms|notifications?|public[-_ ]?api)(?:[^a-z0-9]|$)/i,
  },
]

function detectDomainsInText(text: string | null | undefined): AlwaysForReviewDomain[] {
  if (!text || !text.trim()) return []
  const matched: AlwaysForReviewDomain[] = []
  for (const entry of DOMAIN_PATTERNS) {
    if (entry.pattern.test(text)) matched.push(entry.domain)
  }
  return matched
}

function asAttributesRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

export type RiskEntitySnapshot = {
  key: string
  slug?: string | null
  name: string
  kind?: string | null
  profile?: string | null
  summary?: string | null
  clientVisible?: boolean
  attributes?: unknown
}

export type RiskStatementSnapshot = {
  risk: string
  kind: string
  scope: string
  title: string
  statement: string
}

export type BehaviourRiskFloor = {
  minRisk: KnowledgeRisk
  alwaysForReview: boolean
  reasons: AlwaysForReviewReason[]
}

/**
 * Authoritative server evaluation of "always for review" and minimum risk
 * from the owning entity, its bound code paths, the statement's risk, and the
 * change's own summary/before/after text. A change linked to neither an entity
 * nor a statement always needs review. Never trusts an agent's self-assigned
 * low risk or `needsReview: false`.
 */
export function evaluateBehaviourRiskFloor(input: {
  entity?: RiskEntitySnapshot | null
  entityPaths?: readonly string[]
  statement?: RiskStatementSnapshot | null
  entityHighestStatementRisk?: KnowledgeRisk | null
  entityHasPermissionOrCustomerStatement?: boolean
  category?: BehaviourCategory
  summary?: string | null
  before?: string | null
  after?: string | null
}): BehaviourRiskFloor {
  const reasons = new Set<AlwaysForReviewReason>()
  let minRisk: KnowledgeRisk = 'low'

  const entity = input.entity
  if (entity) {
    if (entity.clientVisible) reasons.add('customer-visible')
    if (
      entity.kind === 'ui-surface' ||
      entity.profile === 'ui-surface'
    ) {
      reasons.add('customer-visible')
    }
    const attrs = asAttributesRecord(entity.attributes)
    if (typeof attrs.domain === 'string') {
      for (const domain of detectDomainsInText(attrs.domain))
        reasons.add(domain)
    }
    if (Array.isArray(attrs.tags)) {
      for (const tag of attrs.tags) {
        if (typeof tag === 'string') {
          for (const domain of detectDomainsInText(tag)) reasons.add(domain)
        }
      }
    }
    for (const field of [entity.key, entity.slug, entity.name, entity.summary]) {
      for (const domain of detectDomainsInText(field)) reasons.add(domain)
    }
  }

  for (const path of input.entityPaths ?? []) {
    // Skip top-level container folder like apps/<app>/ so apps/invoice doesn't tag unrelated internals
    const stripped = path.replace(/^(?:apps|packages|services)\/[^/]+\//, '')
    for (const domain of detectDomainsInText(stripped)) reasons.add(domain)
  }

  const statement = input.statement
  if (statement) {
    const stmtRisk = parseRisk(statement.risk)
    minRisk = maxRisk(minRisk, stmtRisk)
    if (RISK_RANK[stmtRisk] >= RISK_RANK.high) {
      reasons.add('statement-risk')
    }
    if (statement.kind === 'permission') {
      reasons.add('permissions')
    }
    if (statement.scope === 'customer') {
      reasons.add('customer-visible')
    }
    for (const domain of detectDomainsInText(
      `${statement.title} ${statement.statement}`
    )) {
      reasons.add(domain)
    }
  } else if (entity) {
    // When no specific statement was linked, an entity's own high/critical
    // statements still lift the server floor so an agent cannot bypass risk
    // by omitting `statementId`.
    if (
      input.entityHighestStatementRisk &&
      RISK_RANK[input.entityHighestStatementRisk] >= RISK_RANK.high
    ) {
      minRisk = maxRisk(minRisk, input.entityHighestStatementRisk)
      reasons.add('entity-high-risk-statement')
    }
    if (input.entityHasPermissionOrCustomerStatement) {
      reasons.add('permissions')
    }
  }

  // Scan the change's own summary, before, and after text so an agent cannot
  // bypass always-for-review domains by omitting entity/statement or using a
  // generically named entity.
  for (const text of [input.summary, input.before, input.after]) {
    for (const domain of detectDomainsInText(text)) reasons.add(domain)
  }

  // A change attached to neither an entity nor a statement cannot rely on
  // entity/rule metadata for risk classification, so it always needs review.
  if (!entity && !statement) {
    reasons.add('unlinked-change')
  }

  // Removing behaviour is always a deletion of behaviour, even without a linked
  // entity or statement.
  if (input.category === 'removed') {
    reasons.add('deletion')
  }

  const hasAlwaysDomain = ALWAYS_FOR_REVIEW_DOMAINS.some((domain) =>
    reasons.has(domain)
  )
  if (hasAlwaysDomain) {
    minRisk = maxRisk(minRisk, 'high')
  }

  const alwaysForReview =
    reasons.size > 0 || RISK_RANK[minRisk] >= RISK_RANK.high

  return {
    minRisk,
    alwaysForReview,
    reasons: [...reasons],
  }
}

/**
 * On create: agent/caller can raise risk or `needsReview`, never lower them
 * below the server floor.
 */
export function enforceBehaviourRiskOnCreate(
  floor: BehaviourRiskFloor,
  requestedRisk?: KnowledgeRisk,
  requestedNeedsReview?: boolean
): { risk: KnowledgeRisk; needsReview: boolean } {
  const risk = maxRisk(floor.minRisk, requestedRisk ?? 'low')
  const needsReview =
    floor.alwaysForReview ||
    Boolean(requestedNeedsReview) ||
    RISK_RANK[risk] >= RISK_RANK.high
  return { risk, needsReview }
}

/**
 * On update: an agent (or service) can raise risk or `needsReview`, never
 * lower them below either the stored state or the server floor. A signed-in
 * person marking a change reviewed clears `needsReview`.
 */
export function enforceBehaviourRiskOnUpdate(params: {
  isPerson: boolean
  currentRisk: KnowledgeRisk
  currentNeedsReview: boolean
  floor: BehaviourRiskFloor
  requestedRisk?: KnowledgeRisk
  requestedNeedsReview?: boolean
  reviewed?: boolean
}): { risk: KnowledgeRisk; needsReview: boolean } {
  if (!params.isPerson) {
    const risk = maxRisk(
      params.currentRisk,
      params.floor.minRisk,
      params.requestedRisk ?? params.currentRisk
    )
    const needsReview =
      params.currentNeedsReview ||
      params.floor.alwaysForReview ||
      Boolean(params.requestedNeedsReview) ||
      RISK_RANK[risk] >= RISK_RANK.high
    return { risk, needsReview }
  }

  const risk = maxRisk(
    params.floor.minRisk,
    params.requestedRisk ?? params.currentRisk
  )
  if (params.reviewed === true) {
    return { risk, needsReview: false }
  }
  const needsReview =
    params.requestedNeedsReview !== undefined
      ? params.requestedNeedsReview || params.floor.alwaysForReview
      : params.currentNeedsReview ||
        params.floor.alwaysForReview ||
        RISK_RANK[risk] >= RISK_RANK.high
  return { risk, needsReview }
}
