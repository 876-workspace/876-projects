import { z } from 'zod'
import {
  finalPullRequestGate,
  forwardOnlyGuard,
  isDevelopmentTrigger,
  isNoAction,
  selectDevelopmentRule,
  tierAllowsTrigger,
  COMPLETING_TRIGGERS,
  type DevelopmentEventFacts,
  type DevelopmentRuleInput,
  type LinkedPullRequest,
} from '../modules/automation/automation.development.js'
import type { AutomationAction } from '../modules/automation/automation.schemas.js'
import type {
  AutomationEventRow,
  AutomationRuleRow,
} from '../modules/automation/automation.serializers.js'
import { toDevelopmentRule } from '../modules/automation/automation.service.js'

/** The integration actor: state changes go through the Issue service as this system actor. */
export const INTEGRATION_ACTOR = {
  type: 'system' as const,
  id: 'integration:github',
}

const payloadSchema = z.object({
  organizationId: z.string().min(1),
  issueId: z.string().min(1),
  projectId: z.string().nullable().optional(),
  teamId: z.string().nullable().optional(),
  repositoryId: z.string().nullable().optional(),
  codePullRequestId: z.string().nullable().optional(),
  tier: z.string().nullable().optional(),
  targetBranch: z.string().nullable().optional(),
  sourceBranch: z.string().nullable().optional(),
  draft: z.boolean().nullable().optional(),
  deliveryId: z.string().nullable().optional(),
  actorGithubUserId: z.string().nullable().optional(),
  actorUserId: z.string().nullable().optional(),
})
export type DevelopmentEventPayload = z.infer<typeof payloadSchema>

export type DevelopmentIssueState = {
  statusKey: string
  category: string
  assigneeUserId: string | null
}

export type RunRecord = {
  ruleId: string
  eventId: string
  deliveryId: string
  issueId: string
  status: 'succeeded' | 'failed' | 'skipped' | 'SHADOW_ONLY'
  errorCode: string | null
  selectedReason: string
  skipReason: string | null
  attempt: number
}

/** Everything the evaluator touches, injected so decisions are testable without a database. */
export type DevelopmentDeps = {
  loadIssue(organizationId: string, issueId: string): Promise<DevelopmentIssueState | null>
  categoryOfState(organizationId: string, stateKey: string): Promise<string | null>
  linkedPullRequests(tenantId: string, issueId: string): Promise<LinkedPullRequest[]>
  resolveUserByGitHubId(tenantId: string, githubUserId: string): Promise<string | null>
  /** Runs one ordinary automation action through the Issue service as the integration actor. */
  execute(action: AutomationAction, ruleId: string, issueId: string, causationDepth: number, organizationId: string): Promise<{ ok: true } | { ok: false; errorCode: string }>
  findRun(ruleId: string, deliveryId: string, issueId: string): Promise<{ status: string } | null>
  recordRun(run: RunRecord): Promise<void>
}

export type DevelopmentCounts = { succeeded: number; failed: number; skipped: number; shadow: number }

type Mode = 'active' | 'shadow'

type Plan = {
  skipReason: string | null
  /** Actions that survived the guards, in order. */
  actions: AutomationAction[]
  /** Reasons individual actions were dropped. */
  dropped: string[]
}

/**
 * Decides, from current state, which of a rule's actions may run. Reads only,
 * so shadow mode reports exactly what an active rule would have done or skipped.
 */
export async function planActions(
  rule: DevelopmentRuleInput & { rawActions: AutomationAction[] },
  payload: DevelopmentEventPayload,
  trigger: DevelopmentEventFacts['trigger'],
  tenantId: string,
  deps: DevelopmentDeps
): Promise<Plan> {
  const tier = tierAllowsTrigger(payload.tier ?? null, trigger)
  if (!tier.ok) return { skipReason: tier.reason, actions: [], dropped: [] }
  if (isNoAction(rule))
    return { skipReason: 'no-action-rule', actions: [], dropped: [] }
  const issue = await deps.loadIssue(payload.organizationId, payload.issueId)
  if (!issue) return { skipReason: 'issue-not-found', actions: [], dropped: [] }
  const actions: AutomationAction[] = []
  const dropped: string[] = []
  for (const action of rule.rawActions) {
    if (action.type === 'set-field' && action.fieldKey === 'state') {
      if (typeof action.value !== 'string') {
        dropped.push('state:invalid-value')
        continue
      }
      const target = await deps.categoryOfState(payload.organizationId, action.value)
      if (!target) {
        dropped.push('state:unknown-state')
        continue
      }
      const guard = forwardOnlyGuard(issue.category, target)
      if (!guard.ok) {
        dropped.push(`state:${guard.reason}`)
        continue
      }
      // A completing trigger is gated on the other linked pull requests.
      if (COMPLETING_TRIGGERS.includes(trigger)) {
        const linked = await deps.linkedPullRequests(tenantId, payload.issueId)
        const gate = finalPullRequestGate(payload.codePullRequestId ?? '', linked)
        if (!gate.ok) {
          dropped.push(`state:${gate.reason}`)
          continue
        }
      }
      actions.push(action)
      continue
    }
    if (action.type === 'assign-github-actor') {
      if (issue.assigneeUserId && !action.overwrite) {
        dropped.push('assign:already-assigned')
        continue
      }
      const userId =
        payload.actorUserId ??
        (payload.actorGithubUserId
          ? await deps.resolveUserByGitHubId(tenantId, payload.actorGithubUserId)
          : null)
      if (!userId) {
        dropped.push(
          payload.actorGithubUserId ? 'assign:github-user-unmapped' : 'assign:no-actor'
        )
        continue
      }
      actions.push({ type: 'assign', userId })
      continue
    }
    actions.push(action)
  }
  const skipReason =
    actions.length === 0 && dropped.length > 0 ? dropped.join(';') : null
  return { skipReason, actions, dropped }
}

/**
 * Handles one development.* event. Active and shadow rules are selected
 * separately by precedence; the active choice runs, the shadow choice only
 * records what it would have done. Idempotent per delivery, rule and Issue.
 */
export async function processDevelopmentEvent(
  event: AutomationEventRow,
  rules: readonly AutomationRuleRow[],
  deps: DevelopmentDeps
): Promise<DevelopmentCounts> {
  const counts: DevelopmentCounts = { succeeded: 0, failed: 0, skipped: 0, shadow: 0 }
  if (!isDevelopmentTrigger(event.type)) return counts
  const parsed = payloadSchema.safeParse(event.payload)
  if (!parsed.success) return counts
  const payload = parsed.data
  const trigger = event.type
  const facts: DevelopmentEventFacts = {
    trigger,
    projectId: payload.projectId ?? null,
    teamId: payload.teamId ?? null,
    repositoryId: payload.repositoryId ?? null,
    targetBranch: payload.targetBranch ?? null,
    sourceBranch: payload.sourceBranch ?? null,
    draft: payload.draft ?? null,
  }
  const rawById = new Map(rules.map((row) => [row.id, row]))
  const inputs = rules.map(toDevelopmentRule)
  const deliveryId = payload.deliveryId ?? event.id
  const attempt = event.attempts + 1
  for (const mode of ['active', 'shadow'] as Mode[]) {
    const selection = selectDevelopmentRule(inputs, facts, mode)
    const selected = selection.selected
    if (!selected) continue
    const existing = await deps.findRun(selected.id, deliveryId, payload.issueId)
    if (existing && existing.status !== 'failed') {
      counts.skipped++
      continue
    }
    const raw = rawById.get(selected.id)!
    const rawActions = Array.isArray(raw.actions) ? (raw.actions as AutomationAction[]) : []
    const plan = await planActions(
      { ...selected, rawActions },
      payload,
      trigger,
      event.tenantId,
      deps
    )
    const base = {
      ruleId: selected.id,
      eventId: event.id,
      deliveryId,
      issueId: payload.issueId,
      selectedReason: selection.reason,
      attempt,
    }
    if (mode === 'shadow') {
      await deps.recordRun({
        ...base,
        status: 'SHADOW_ONLY',
        errorCode: null,
        skipReason: plan.skipReason ?? (plan.dropped.join(';') || null),
      })
      counts.shadow++
      continue
    }
    if (plan.skipReason) {
      await deps.recordRun({ ...base, status: 'skipped', errorCode: null, skipReason: plan.skipReason })
      counts.skipped++
      continue
    }
    let failure: string | null = null
    for (const action of plan.actions) {
      const result = await deps.execute(
        action,
        selected.id,
        payload.issueId,
        event.causationDepth + 1,
        payload.organizationId
      )
      if (!result.ok) {
        failure = result.errorCode
        break
      }
    }
    await deps.recordRun({
      ...base,
      status: failure ? 'failed' : 'succeeded',
      errorCode: failure,
      skipReason: plan.dropped.length ? plan.dropped.join(';') : null,
    })
    if (failure) counts.failed++
    else counts.succeeded++
  }
  return counts
}
