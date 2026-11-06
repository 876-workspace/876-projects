import { branchRegexMatches, validateBranchRegex } from './safe-regex.js'

/**
 * Pure decision logic for development.* automation: rule selection by
 * precedence, branch conditions, the forward-only workflow guard and the
 * final-PR gate. Nothing here reads or writes the database.
 */

export const DEVELOPMENT_TRIGGERS = [
  'development.branch.created',
  'development.branch.copied',
  'development.pull-request.drafted',
  'development.pull-request.opened',
  'development.pull-request.ready',
  'development.pull-request.review-requested',
  'development.pull-request.approved',
  'development.pull-request.changes-requested',
  'development.pull-request.ready-for-merge',
  'development.pull-request.checks-passed',
  'development.pull-request.checks-failed',
  'development.pull-request.merged',
  'development.pull-request.closed',
  'development.commit.default-branch',
] as const
export type DevelopmentTrigger = (typeof DEVELOPMENT_TRIGGERS)[number]

export const isDevelopmentTrigger = (
  value: string
): value is DevelopmentTrigger =>
  (DEVELOPMENT_TRIGGERS as readonly string[]).includes(value)

/** Triggers that complete work; only closing-tier links may fire them. */
export const COMPLETING_TRIGGERS: readonly DevelopmentTrigger[] = [
  'development.pull-request.merged',
  'development.commit.default-branch',
]

export type BranchMatcher = { type: 'exact' | 'regex'; value: string }
export type DevelopmentConditions = {
  targetBranch?: BranchMatcher
  sourceBranch?: BranchMatcher
  repositoryId?: string
  draft?: boolean
}

export type DevelopmentRuleInput = {
  id: string
  projectId: string | null
  teamId: string | null
  enabled: boolean
  mode: 'active' | 'shadow'
  priority: number
  createdAt: number
  trigger: string
  developmentConditions: DevelopmentConditions
  actions: ReadonlyArray<{ type: string }>
}

export type DevelopmentEventFacts = {
  trigger: DevelopmentTrigger
  projectId: string | null
  teamId: string | null
  repositoryId: string | null
  targetBranch: string | null
  sourceBranch: string | null
  draft: boolean | null
}

export function matchesBranch(
  matcher: BranchMatcher | undefined,
  branch: string | null
): boolean {
  if (!matcher) return true
  if (branch === null) return false
  return matcher.type === 'exact'
    ? matcher.value === branch
    : branchRegexMatches(matcher.value, branch)
}

export function matchesDevelopmentConditions(
  conditions: DevelopmentConditions,
  facts: DevelopmentEventFacts
): boolean {
  if (!matchesBranch(conditions.targetBranch, facts.targetBranch)) return false
  if (!matchesBranch(conditions.sourceBranch, facts.sourceBranch)) return false
  if (
    conditions.repositoryId !== undefined &&
    conditions.repositoryId !== facts.repositoryId
  )
    return false
  if (conditions.draft !== undefined && conditions.draft !== facts.draft)
    return false
  return true
}

export const PRECEDENCE_LABELS = {
  1: 'project + exact branch',
  2: 'project + regex branch',
  3: 'team + branch',
  4: 'project-wide',
  5: 'team-wide',
  6: 'workspace',
} as const
export type PrecedenceRank = keyof typeof PRECEDENCE_LABELS

/**
 * Where a rule sits in the precedence order for an event, or null when its
 * scope does not cover the event (another project or team).
 */
export function precedenceRank(
  rule: DevelopmentRuleInput,
  facts: DevelopmentEventFacts
): PrecedenceRank | null {
  if (rule.projectId !== null && rule.projectId !== facts.projectId) return null
  if (rule.teamId !== null && rule.teamId !== facts.teamId) return null
  const { targetBranch, sourceBranch } = rule.developmentConditions
  const branchMatchers = [targetBranch, sourceBranch].filter(
    (matcher): matcher is BranchMatcher => matcher !== undefined
  )
  const hasBranch = branchMatchers.length > 0
  if (rule.projectId !== null) {
    if (!hasBranch) return 4
    return branchMatchers.some((matcher) => matcher.type === 'regex') ? 2 : 1
  }
  if (rule.teamId !== null) return hasBranch ? 3 : 5
  return 6
}

export type RuleCandidateReport = {
  ruleId: string
  rank: PrecedenceRank | null
  matched: boolean
  reason: string
}
export type RuleSelection<T extends DevelopmentRuleInput> = {
  selected: T | null
  candidates: RuleCandidateReport[]
  reason: string
}

const describe = (rank: PrecedenceRank, rule: DevelopmentRuleInput) =>
  `${PRECEDENCE_LABELS[rank]} (rank ${rank}, priority ${rule.priority})`

/**
 * Picks at most one rule of one mode: the lowest rank, then the highest
 * priority, then the oldest. A `no-action` rule is an ordinary rule here, so it
 * suppresses lower-precedence rules the same way any other rule does.
 */
export function selectDevelopmentRule<T extends DevelopmentRuleInput>(
  rules: readonly T[],
  facts: DevelopmentEventFacts,
  mode: 'active' | 'shadow'
): RuleSelection<T> {
  const candidates: RuleCandidateReport[] = []
  const matching: Array<{ rule: T; rank: PrecedenceRank }> = []
  for (const rule of rules) {
    if (rule.mode !== mode || rule.trigger !== facts.trigger) continue
    if (!rule.enabled) {
      candidates.push({ ruleId: rule.id, rank: null, matched: false, reason: 'disabled' })
      continue
    }
    const rank = precedenceRank(rule, facts)
    if (rank === null) {
      candidates.push({ ruleId: rule.id, rank: null, matched: false, reason: 'scope-mismatch' })
      continue
    }
    if (!matchesDevelopmentConditions(rule.developmentConditions, facts)) {
      candidates.push({ ruleId: rule.id, rank, matched: false, reason: 'conditions-not-met' })
      continue
    }
    candidates.push({ ruleId: rule.id, rank, matched: true, reason: describe(rank, rule) })
    matching.push({ rule, rank })
  }
  matching.sort(
    (a, b) =>
      a.rank - b.rank ||
      b.rule.priority - a.rule.priority ||
      a.rule.createdAt - b.rule.createdAt ||
      a.rule.id.localeCompare(b.rule.id)
  )
  const first = matching[0]
  if (!first)
    return { selected: null, candidates, reason: 'no-matching-rule' }
  const others = matching.length - 1
  return {
    selected: first.rule,
    candidates,
    reason: `selected ${describe(first.rank, first.rule)}${others > 0 ? `; ${others} lower-precedence rule(s) not applied` : ''}`,
  }
}

export const isNoAction = (rule: Pick<DevelopmentRuleInput, 'actions'>) =>
  rule.actions.some((action) => action.type === 'no-action')

/** Workflow categories in forward order. Canceled is outside the order. */
const CATEGORY_ORDER = ['triage', 'backlog', 'unstarted', 'started', 'completed'] as const

export type ForwardDecision = { ok: true } | { ok: false; reason: string }

/**
 * Automation only moves Issues forward. Equal and earlier targets are skipped,
 * and a canceled Issue is never moved, so a late event cannot reopen work.
 */
export function forwardOnlyGuard(
  currentCategory: string,
  targetCategory: string
): ForwardDecision {
  if (currentCategory === 'canceled')
    return { ok: false, reason: 'issue-canceled' }
  if (targetCategory === 'canceled')
    return { ok: false, reason: 'target-canceled' }
  const from = CATEGORY_ORDER.indexOf(currentCategory as never)
  const to = CATEGORY_ORDER.indexOf(targetCategory as never)
  if (from === -1 || to === -1) return { ok: false, reason: 'unknown-category' }
  return to > from
    ? { ok: true }
    : { ok: false, reason: `not-forward:${currentCategory}->${targetCategory}` }
}

export type LinkedPullRequest = {
  id: string
  tier: string | null
  state: string
}

/**
 * Final-PR gate. A merge moves the Issue only when no other closing-tier pull
 * request linked to it is still open. Closed-unmerged pull requests never block.
 */
export function finalPullRequestGate(
  mergedPullRequestId: string,
  linked: readonly LinkedPullRequest[]
): ForwardDecision {
  const blocking = linked.filter(
    (pullRequest) =>
      pullRequest.id !== mergedPullRequestId &&
      pullRequest.tier === 'closing' &&
      pullRequest.state === 'open'
  )
  return blocking.length === 0
    ? { ok: true }
    : { ok: false, reason: `other-closing-pull-requests-open:${blocking.length}` }
}

/** Relation links never automate; non-closing links never complete work. */
export function tierAllowsTrigger(
  tier: string | null,
  trigger: DevelopmentTrigger
): ForwardDecision {
  if (tier === 'closing') return { ok: true }
  if (tier === 'non-closing')
    return COMPLETING_TRIGGERS.includes(trigger)
      ? { ok: false, reason: 'tier-non-closing' }
      : { ok: true }
  return { ok: false, reason: tier === 'relation' ? 'tier-relation' : 'tier-unknown' }
}

export { validateBranchRegex }

export function validateDevelopmentConditions(
  conditions: DevelopmentConditions
): { ok: true } | { ok: false; reason: string; field: string } {
  for (const field of ['targetBranch', 'sourceBranch'] as const) {
    const matcher = conditions[field]
    if (!matcher) continue
    if (matcher.type === 'regex') {
      const result = validateBranchRegex(matcher.value)
      if (!result.ok) return { ok: false, reason: result.reason, field }
    } else if (matcher.value.length === 0 || matcher.value.length > 255)
      return { ok: false, reason: 'invalid-branch', field }
  }
  return { ok: true }
}
