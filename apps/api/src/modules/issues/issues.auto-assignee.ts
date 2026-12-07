import { z } from 'zod'
import { definePreference } from '@876/projects/preferences'
import type { IssueActor } from './issue-authorization.js'
import type { UpdateIssueBody } from './issues.schemas.js'

export const AUTO_ASSIGN_AGENT_WORK_SETTING_KEY = 'autoAssignAgentWork'

export const AUTO_ASSIGN_AGENT_WORK_PREFERENCE = definePreference({
  key: AUTO_ASSIGN_AGENT_WORK_SETTING_KEY,
  group: 'delegation',
  label: 'Automatically assign agent work',
  description:
    'Assign unassigned Issues to the person an agent or API caller works for when work starts or finishes.',
  scopes: ['organization', 'team', 'project'],
  schema: z.boolean(),
  default: true,
  enforced: true,
  agentVisible: false,
})

const SYNTHETIC_IDENTITY_IDS = new Set(['local-operator'])

export type AutomaticAssigneeReason =
  | 'status-started'
  | 'status-review'
  | 'status-done'
  | 'run-started'
  | 'session-started'

export type IssueAutoAssignContext = {
  reason: AutomaticAssigneeReason
  sessionId?: string | null
  runId?: string | null
  runCreatorUserId?: string | null
}

export type AutomaticAssigneeStatusMove = {
  changed: boolean
  fromKey?: string | null
  fromCategory?: string | null
  toKey?: string | null
  toCategory?: string | null
}

export type AutomaticAssigneeMetadata = {
  automatic: true
  reason: AutomaticAssigneeReason
  sessionId?: string
  runId?: string
}

export type AutomaticAssigneeContext = {
  actor?: IssueActor
  createSource?: 'api' | 'mcp' | 'integration' | 'import'
  organizationId?: string
  automationRuleId?: string
  sessionId?: string | null
  runId?: string | null
  runCreatorUserId?: string | null
  tokenOwnerUserId?: string | null
  autoAssign?: IssueAutoAssignContext
  autoAssignAgentWork?: boolean
}

export type AutomaticAssigneeResolvers = {
  findExecutionRun?: (
    organizationId: string,
    executionId: string
  ) => Promise<{ runId: string; createdByUserId: string | null } | null>
  isProjectSettingEnabled?: (
    organizationId: string,
    projectId: string | null
  ) => Promise<boolean>
}

export type ResolveAutomaticAssigneeInput = {
  existing: {
    assigneeUserId: string | null
    projectId: string | null
    status?: string | null
  }
  body: Pick<
    UpdateIssueBody,
    'assigneeUserId' | 'actor' | 'actorUserId' | 'status'
  >
  context?: AutomaticAssigneeContext
  status?: AutomaticAssigneeStatusMove | null
  resolvers?: AutomaticAssigneeResolvers
}

function isHumanUserId(value: string | null | undefined): value is string {
  const trimmed = value?.trim()
  if (!trimmed) return false
  if (SYNTHETIC_IDENTITY_IDS.has(trimmed)) return false
  if (trimmed.startsWith('agex_') || trimmed.startsWith('automation:'))
    return false
  return true
}

function isReviewState(state: {
  toKey?: string | null
  toCategory?: string | null
}): boolean {
  const key = state.toKey?.trim().toLowerCase() ?? ''
  return key === 'in-review' || key === 'in_review' || key === 'review'
}

function effectiveFromCategory(status: AutomaticAssigneeStatusMove): string | null {
  if (status.fromCategory) return status.fromCategory
  const key = status.fromKey?.trim().toLowerCase()
  if (key === 'todo') return 'unstarted'
  if (key === 'backlog') return 'backlog'
  return null
}

export function shouldAutoAssignForStatus(
  status: AutomaticAssigneeStatusMove | null | undefined
): boolean {
  if (!status || !status.changed) return false
  if (status.toCategory === 'completed') return true
  if (isReviewState(status)) return true
  const fromCategory = effectiveFromCategory(status)
  return (
    (fromCategory === 'unstarted' || fromCategory === 'backlog') &&
    status.toCategory === 'started'
  )
}

export function automaticAssigneeReason(
  status: AutomaticAssigneeStatusMove | null | undefined,
  context?: AutomaticAssigneeContext
): AutomaticAssigneeReason | null {
  if (context?.autoAssign?.reason) return context.autoAssign.reason
  if (!status || !status.changed) return null
  if (status.toCategory === 'completed') return 'status-done'
  if (isReviewState(status)) return 'status-review'
  const fromCategory = effectiveFromCategory(status)
  if (
    (fromCategory === 'unstarted' || fromCategory === 'backlog') &&
    status.toCategory === 'started'
  ) {
    return 'status-started'
  }
  return null
}

export function buildAutomaticAssigneeMetadata(input: {
  reason: AutomaticAssigneeReason
  sessionId?: string | null
  runId?: string | null
}): AutomaticAssigneeMetadata {
  const sessionId = input.sessionId?.trim() || undefined
  const runId = input.runId?.trim() || undefined
  return {
    automatic: true,
    reason: input.reason,
    ...(sessionId ? { sessionId } : {}),
    ...(runId ? { runId } : {}),
  }
}

function resolvedActor(
  body: Pick<UpdateIssueBody, 'actor' | 'actorUserId'>,
  context?: AutomaticAssigneeContext
): IssueActor {
  if (context?.actor) return context.actor
  if (context?.automationRuleId)
    return { type: 'system', id: `automation:${context.automationRuleId}` }
  if (body.actor) return body.actor
  if (body.actorUserId) return { type: 'user', id: body.actorUserId }
  return { type: 'system' }
}

function isWebPersonCaller(
  body: Pick<UpdateIssueBody, 'actor' | 'actorUserId'>,
  context?: AutomaticAssigneeContext
): boolean {
  if (context?.autoAssign) return false
  if (context?.createSource === 'api' || context?.createSource === 'mcp')
    return false
  if (
    context?.sessionId ||
    context?.runId ||
    context?.runCreatorUserId ||
    context?.tokenOwnerUserId
  )
    return false
  const actor = resolvedActor(body, context)
  return actor.type === 'user'
}

export function resolveActingSessionId(
  body: Pick<UpdateIssueBody, 'actor' | 'actorUserId'>,
  context?: AutomaticAssigneeContext
): string | null {
  const fromContext =
    context?.autoAssign?.sessionId?.trim() || context?.sessionId?.trim()
  if (fromContext) return fromContext
  const actor = resolvedActor(body, context)
  if (actor.type === 'agent' && actor.id?.trim()) return actor.id.trim()
  return null
}

async function lookupExecutionRun(
  organizationId: string,
  executionId: string,
  resolvers?: AutomaticAssigneeResolvers
): Promise<{ runId: string; createdByUserId: string | null } | null> {
  if (resolvers?.findExecutionRun) {
    return resolvers.findExecutionRun(organizationId, executionId)
  }
  const repository = await import('./issues.repository.js')
  return repository.findExecutionRunContext(organizationId, executionId)
}

async function isProjectAutoAssignEnabled(
  organizationId: string | undefined,
  projectId: string | null,
  context?: AutomaticAssigneeContext,
  resolvers?: AutomaticAssigneeResolvers
): Promise<boolean> {
  if (typeof context?.autoAssignAgentWork === 'boolean') {
    return context.autoAssignAgentWork
  }
  if (!organizationId) return true
  if (resolvers?.isProjectSettingEnabled) {
    return resolvers.isProjectSettingEnabled(organizationId, projectId)
  }
  const repository = await import('./issues.repository.js')
  return repository.isAutoAssignAgentWorkEnabled(organizationId, projectId)
}

/**
 * Resolves the automatic assignee user ID for an Issue mutation (D01, D02).
 *
 * Returns null when:
 * - the Issue already has an assignee,
 * - the request explicitly mentioned `assigneeUserId` (including `null`),
 * - the caller is a person using the web app,
 * - the transition/trigger does not qualify,
 * - no human Run creator or token owner can be resolved, or
 * - the project setting `autoAssignAgentWork` is off.
 */
export async function resolveAutomaticAssignee({
  existing,
  body,
  context,
  status,
  resolvers,
}: ResolveAutomaticAssigneeInput): Promise<string | null> {
  if (existing.assigneeUserId) return null
  if (body.assigneeUserId !== undefined) return null
  if (isWebPersonCaller(body, context)) return null

  const reason = automaticAssigneeReason(status, context)
  if (!reason) return null

  // D01: Run creator first, then human owner of the token making the call.
  let candidate: string | null = null
  const providedRunCreator =
    context?.autoAssign?.runCreatorUserId !== undefined
      ? context.autoAssign.runCreatorUserId
      : context?.runCreatorUserId

  if (providedRunCreator !== undefined) {
    if (isHumanUserId(providedRunCreator)) candidate = providedRunCreator.trim()
  } else {
    const sessionId = resolveActingSessionId(body, context)
    if (sessionId && context?.organizationId) {
      const runInfo = await lookupExecutionRun(
        context.organizationId,
        sessionId,
        resolvers
      )
      if (isHumanUserId(runInfo?.createdByUserId)) {
        candidate = runInfo.createdByUserId.trim()
      }
    }
  }

  if (!candidate && isHumanUserId(context?.tokenOwnerUserId)) {
    candidate = context.tokenOwnerUserId.trim()
  }

  if (!candidate) return null

  const enabled = await isProjectAutoAssignEnabled(
    context?.organizationId,
    existing.projectId ?? null,
    context,
    resolvers
  )
  if (!enabled) return null

  return candidate
}
