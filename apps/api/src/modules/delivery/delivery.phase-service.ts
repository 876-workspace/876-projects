import { assertDecisionApprovalAllowed } from './delivery.decision-approval.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { resolveDecisionScope } from './delivery.decision-scope.js'
import * as repository from './delivery.repository.js'
import {
  resolveEnabledTenant,
  resolveRun,
  type ServiceResult,
} from './delivery.service.js'
import type { CreateScopedDecisionBody } from './delivery.schemas.js'
import {
  serializeBrief,
  serializeDecision,
  type BriefRow,
  type SerializedBrief,
  type SerializedDecision,
} from './delivery.serializers.js'

type Scope = { planId: string } | { phaseId: string }

/**
 * A phase's current Brief is the newest Brief with that phase that is not
 * superseded, across all Runs. Revisions are new Briefs linked through
 * predecessorBriefId whose predecessor becomes `superseded`.
 */
export function selectCurrentBrief<
  T extends { status: string; createdAt: bigint | number; id: string },
>(briefs: readonly T[]): T | null {
  const live = briefs.filter((brief) => brief.status !== 'superseded')
  live.sort((a, b) => {
    const delta = Number(b.createdAt) - Number(a.createdAt)
    return delta !== 0 ? delta : b.id.localeCompare(a.id)
  })
  return live[0] ?? null
}

export async function listPhaseBriefs(
  organizationId: string,
  phaseId: string,
  options: { current?: boolean } = {}
): Promise<ServiceResult<SerializedBrief[]>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return { data: null, error: tenant.error }
  const phase = await repository.retrievePlanPhase(tenant.data.id, phaseId)
  if (!phase)
    return { data: null, error: getError('projects/plan-phase-not-found') }
  const rows: BriefRow[] = await repository.listBriefsByPhase(
    tenant.data.id,
    phase.id
  )
  const selected = options.current
    ? [selectCurrentBrief(rows)].filter((row) => row !== null)
    : rows
  return { data: selected.map(serializeBrief), error: null }
}

async function resolveScope(
  tenantId: string,
  scope: Scope
): Promise<ServiceResult<{ planId: string | null; phaseId: string | null }>> {
  const resolved = await resolveDecisionScope(tenantId, scope)
  if (resolved.error !== null) return resolved
  return {
    data: { planId: resolved.data.planId, phaseId: resolved.data.phaseId },
    error: null,
  }
}

export async function listScopedDecisions(
  organizationId: string,
  scope: Scope
): Promise<ServiceResult<SerializedDecision[]>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return { data: null, error: tenant.error }
  const resolved = await resolveScope(tenant.data.id, scope)
  if (resolved.error !== null) return resolved
  const rows = await repository.listDecisionsByScope(
    tenant.data.id,
    'phaseId' in scope ? { phaseId: scope.phaseId } : { planId: scope.planId }
  )
  return { data: rows.map(serializeDecision), error: null }
}

async function validateScopedExecution(
  tenantId: string,
  projectId: string,
  executionId: string | null | undefined
): Promise<ProjectsError | null> {
  if (!executionId) return null
  const execution = await repository.retrieveExecution(tenantId, executionId)
  if (!execution) return getError('projects/execution-not-found')
  const run = await resolveRun(tenantId, execution.runId)
  if (run.error !== null || run.data.projectId !== projectId)
    return getError('projects/execution-not-found')
  return null
}

/** Creates a Decision owned by a Plan or phase, with no Run. */
export async function createScopedDecision(
  organizationId: string,
  scope: Scope,
  body: CreateScopedDecisionBody,
  options: { agentCaller?: boolean; actorUserId?: string | null } = {}
): Promise<ServiceResult<SerializedDecision>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return { data: null, error: tenant.error }
  const tenantId = tenant.data.id
  const resolved = await resolveScope(tenantId, scope)
  if (resolved.error !== null) return resolved
  const owner =
    'phaseId' in scope
      ? await repository.retrievePlanPhase(tenantId, scope.phaseId)
      : await repository.retrievePlanScope(tenantId, scope.planId)
  if (!owner) return { data: null, error: getError('projects/plan-not-found') }
  const attribution = await validateScopedExecution(
    tenantId,
    owner.projectId,
    body.executionId
  )
  if (attribution !== null) return { data: null, error: attribution }
  const approval = await assertDecisionApprovalAllowed({
    projectId: owner.projectId,
    status: body.status,
    executionId: body.executionId,
    agentCaller: options.agentCaller,
  })
  if (approval !== null) return { data: null, error: approval }
  if (body.status === 'superseded') {
    return {
      data: null,
      error: getError('projects/decision-transition-invalid', {
        params: { from: 'new', to: 'superseded' },
      }),
    }
  }
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  const isImported = body.provenance === 'imported'
  const isDecided =
    (body.status === 'accepted' || body.status === 'rejected') && !isImported
  const decidedAt = isDecided ? timestamp : null
  const decidedByExecutionId = isDecided ? (body.executionId ?? null) : null
  const decidedByUserId = isDecided ? (options.actorUserId ?? null) : null
  const revisionAuthor = {
    userId: options.actorUserId ?? null,
    executionId: body.executionId ?? null,
  }
  const row = await repository.createDecision({
    id: generateId('decision'),
    tenantId,
    projectId: owner.projectId,
    number:
      body.provenance === 'imported'
        ? (body as { number?: number }).number
        : undefined,
    runId: null,
    planId: resolved.data.planId,
    phaseId: resolved.data.phaseId,
    stepId: null,
    title: body.title,
    kind: body.kind,
    createdByExecutionId: body.executionId ?? null,
    decisionMarkdown: body.decisionMarkdown,
    rationaleMarkdown: body.rationaleMarkdown ?? '',
    contextMarkdown: body.contextMarkdown ?? '',
    alternatives: body.alternatives ?? [],
    consequencesMarkdown: body.consequencesMarkdown ?? '',
    verificationMarkdown: body.verificationMarkdown ?? '',
    status: body.status ?? 'proposed',
    decidedAt,
    decidedByUserId,
    decidedByExecutionId,
    provenance: body.provenance ?? 'native',
    sourceRef: body.sourceRef ?? null,
    revisionAuthor,
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  return { data: serializeDecision(row), error: null }
}
