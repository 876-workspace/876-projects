import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import {
  fromDbUnixSeconds,
  nullableFromDbUnixSeconds,
  nowUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import { validateExecutionAuthor } from '../collaboration/index.js'
import type { PlanPhaseProgress } from '@876/projects'
import { countPhaseProgress } from './plan-phases.progress.js'
import * as projects from '../projects/index.js'
import * as tenants from '../tenants/index.js'
import type {
  PhaseNoteCreateInput,
  PlanPhaseCreateInput,
  PlanPhaseUpdateInput,
} from './plan-phases.schemas.js'
import * as repository from './plan-phases.repository.js'
import * as reads from './plans.reads.js'

type Result<T> = { data: T; error: null } | { data: null; error: ProjectsError }

export type SerializedPlanPhase = {
  object: 'projects.plan-phase'
  id: string
  tenantId: string
  projectId: string
  planId: string
  number: number
  name: string
  title: string
  objectiveMarkdown: string
  status: string
  position: number
  issueIds: string[]
  progress: PlanPhaseProgress
  createdByUserId: string | null
  createdByExecutionId: string | null
  createdAt: number
  updatedAt: number
}

export type SerializedPhaseNote = {
  object: 'projects.phase-note'
  id: string
  tenantId: string
  phaseId: string | null
  briefId: string | null
  briefRevisionId: string | null
  briefRevision: number | null
  kind: string
  bodyMarkdown: string
  issueId: string | null
  authorExecutionId: string | null
  authorUserId: string | null
  resolvedAt: number | null
  sourceRef: string | null
  createdAt: number
}

const AUTO_NUMBER_ATTEMPTS = 3
const DEFAULT_NOTES_LIMIT = 20

export function serializePhase(
  row: repository.PlanPhaseRow,
  briefs: readonly { status: string; count?: number }[] = []
): SerializedPlanPhase {
  return {
    object: 'projects.plan-phase',
    id: row.id,
    tenantId: row.tenantId,
    projectId: row.projectId,
    planId: row.planId,
    number: row.number,
    name: `Phase ${row.number}`,
    title: row.title,
    objectiveMarkdown: row.objectiveMarkdown,
    status: row.status,
    position: row.position,
    issueIds: row.issues.map((link) => link.issueId),
    progress: countPhaseProgress(briefs),
    createdByUserId: row.createdByUserId,
    createdByExecutionId: row.createdByExecutionId,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}

export function serializeNote(
  row: repository.PhaseNoteRow
): SerializedPhaseNote {
  return {
    object: 'projects.phase-note',
    id: row.id,
    tenantId: row.tenantId,
    phaseId: row.phaseId,
    briefId: row.briefId,
    briefRevisionId: row.briefRevisionId ?? null,
    briefRevision: row.briefRevision ?? null,
    kind: row.kind,
    bodyMarkdown: row.bodyMarkdown,
    issueId: row.issueId,
    authorExecutionId: row.authorExecutionId,
    authorUserId: row.authorUserId,
    resolvedAt: nullableFromDbUnixSeconds(row.resolvedAt ?? null),
    sourceRef: row.sourceRef ?? null,
    createdAt: fromDbUnixSeconds(row.createdAt),
  }
}

async function resolvePlan(
  organizationId: string,
  projectRef: string,
  planId: string
): Promise<
  Result<{
    tenantId: string
    projectId: string
    planId: string
    planStatus: string | null
  }>
> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  const resolved = await reads.resolvePlanId(tenant.id, project.id, planId)
  if (!resolved)
    return { data: null, error: getError('projects/plan-not-found') }
  return {
    data: {
      tenantId: tenant.id,
      projectId: project.id,
      planId: resolved.plan.id,
      planStatus: resolved.plan.status ?? null,
    },
    error: null,
  }
}

export async function resolvePhase(
  organizationId: string,
  projectRef: string,
  planId: string,
  phaseId: string
) {
  const plan = await resolvePlan(organizationId, projectRef, planId)
  if (plan.error) return plan
  const phase = await repository.retrievePhase(
    plan.data.tenantId,
    plan.data.planId,
    phaseId
  )
  if (!phase)
    return {
      data: null,
      error: getError('projects/plan-phase-not-found'),
    }
  return { data: { ...plan.data, phase }, error: null }
}

/**
 * Every linked Issue must exist in the Plan's Project (and tenant), unless the
 * caller already proved it may link it: `readableIssueIds` names Issues a plan
 * import checked in any Project, or links the phase already holds.
 */
export async function validateIssueLinks(
  tenantId: string,
  projectId: string,
  issueIds: string[],
  readableIssueIds: ReadonlySet<string> = new Set()
): Promise<ProjectsError | null> {
  const unique = [...new Set(issueIds)].filter(
    (id) => !readableIssueIds.has(id)
  )
  const found = await repository.issueIdsInProject(tenantId, projectId, unique)
  const missing = unique.filter((id) => !found.has(id))
  if (missing.length === 0) return null
  return getError('projects/invalid-request', {
    param: 'issueIds',
    description: `Issues must belong to the Plan's project: ${missing.join(', ')}.`,
  })
}

export async function listPhases(
  organizationId: string,
  projectRef: string,
  planId: string
): Promise<Result<SerializedPlanPhase[]>> {
  const plan = await resolvePlan(organizationId, projectRef, planId)
  if (plan.error) return plan
  const rows = await repository.listPhases(plan.data.tenantId, plan.data.planId)
  const counts = await repository.countBriefsByPhase(
    plan.data.tenantId,
    rows.map((row) => row.id)
  )
  return {
    data: rows.map((row) => serializePhase(row, counts.get(row.id))),
    error: null,
  }
}

export async function retrievePhase(
  organizationId: string,
  projectRef: string,
  planId: string,
  phaseId: string
): Promise<Result<SerializedPlanPhase>> {
  const resolved = await resolvePhase(
    organizationId,
    projectRef,
    planId,
    phaseId
  )
  if (resolved.error) return resolved
  const counts = await repository.countBriefsByPhase(resolved.data.tenantId, [
    resolved.data.phase.id,
  ])
  return {
    data: serializePhase(
      resolved.data.phase,
      counts.get(resolved.data.phase.id)
    ),
    error: null,
  }
}

export async function createPhase(
  organizationId: string,
  projectRef: string,
  planId: string,
  input: PlanPhaseCreateInput,
  options: { readableIssueIds?: ReadonlySet<string> } = {}
): Promise<Result<SerializedPlanPhase>> {
  const plan = await resolvePlan(organizationId, projectRef, planId)
  if (plan.error) return plan
  const { tenantId, projectId } = plan.data
  if (plan.data.planStatus === 'completed') {
    return { data: null, error: getError('plan/completed') }
  }
  const issueIds = [...new Set(input.issueIds ?? [])]
  const linkError = await validateIssueLinks(
    tenantId,
    projectId,
    issueIds,
    options.readableIssueIds
  )
  if (linkError) return { data: null, error: linkError }
  const invalidAuthor = await validateExecutionAuthor(
    organizationId,
    projectId,
    null,
    input.createdByExecutionId
  )
  if (invalidAuthor) return { data: null, error: invalidAuthor }

  const build = (number: number) => ({
    id: generateId('planPhase'),
    tenantId,
    projectId,
    planId: plan.data.planId,
    number,
    title: input.title,
    objectiveMarkdown: input.objectiveMarkdown ?? '',
    status: input.status ?? 'planned',
    position: input.position ?? number,
    createdByUserId: input.createdByUserId ?? null,
    createdByExecutionId: input.createdByExecutionId ?? null,
    issueIds,
    createdAt: toDbUnixSeconds(nowUnixSeconds()),
  })
  const conflict = getError('projects/plan-phase-number-conflict')

  if (input.number !== undefined) {
    if (
      await repository.phaseNumberExists(
        tenantId,
        plan.data.planId,
        input.number
      )
    )
      return { data: null, error: conflict }
    try {
      const created = await repository.createPhase(build(input.number))
      if (created.status === 'completed-run') {
        return { data: null, error: getError('plan/completed') }
      }
      return {
        data: serializePhase(created.row),
        error: null,
      }
    } catch (error) {
      if (repository.isUniqueViolation(error))
        return { data: null, error: conflict }
      throw error
    }
  }

  for (let attempt = 0; attempt < AUTO_NUMBER_ATTEMPTS; attempt += 1) {
    const next =
      (await repository.maxPhaseNumber(tenantId, plan.data.planId)) + 1
    try {
      const created = await repository.createPhase(build(next))
      if (created.status === 'completed-run') {
        return { data: null, error: getError('plan/completed') }
      }
      return {
        data: serializePhase(created.row),
        error: null,
      }
    } catch (error) {
      if (!repository.isUniqueViolation(error)) throw error
    }
  }
  return { data: null, error: conflict }
}

export async function updatePhase(
  organizationId: string,
  projectRef: string,
  planId: string,
  phaseId: string,
  input: PlanPhaseUpdateInput
): Promise<Result<SerializedPlanPhase>> {
  const resolved = await resolvePhase(
    organizationId,
    projectRef,
    planId,
    phaseId
  )
  if (resolved.error) return resolved
  if (resolved.data.planStatus === 'completed') {
    return { data: null, error: getError('plan/completed') }
  }
  const updated = await repository.updatePhase(
    resolved.data.tenantId,
    resolved.data.planId,
    resolved.data.phase.id,
    {
      ...input,
      updatedAt: toDbUnixSeconds(nowUnixSeconds()),
    }
  )
  if (updated.status === 'completed-run') {
    return { data: null, error: getError('plan/completed') }
  }
  const counts = await repository.countBriefsByPhase(resolved.data.tenantId, [
    updated.row.id,
  ])
  return {
    data: serializePhase(updated.row, counts.get(updated.row.id)),
    error: null,
  }
}

/** Replaces the phase's Issue links with exactly `issueIds`. */
export async function setPhaseIssues(
  organizationId: string,
  projectRef: string,
  planId: string,
  phaseId: string,
  issueIds: string[]
): Promise<Result<SerializedPlanPhase>> {
  const resolved = await resolvePhase(
    organizationId,
    projectRef,
    planId,
    phaseId
  )
  if (resolved.error) return resolved
  if (resolved.data.planStatus === 'completed') {
    return { data: null, error: getError('plan/completed') }
  }
  const unique = [...new Set(issueIds)]
  const linkError = await validateIssueLinks(
    resolved.data.tenantId,
    resolved.data.projectId,
    unique,
    new Set(resolved.data.phase.issues.map((link) => link.issueId))
  )
  if (linkError) return { data: null, error: linkError }
  const updated = await repository.replacePhaseIssues(
    resolved.data.tenantId,
    resolved.data.planId,
    resolved.data.phase.id,
    unique,
    toDbUnixSeconds(nowUnixSeconds())
  )
  if (updated.status === 'completed-run') {
    return { data: null, error: getError('plan/completed') }
  }
  const counts = await repository.countBriefsByPhase(resolved.data.tenantId, [
    updated.row.id,
  ])
  return {
    data: serializePhase(updated.row, counts.get(updated.row.id)),
    error: null,
  }
}

/** Links more Issues to a phase; the links it has stay. */
export async function addPhaseIssues(
  organizationId: string,
  projectRef: string,
  planId: string,
  phaseId: string,
  issueIds: string[],
  options: { readableIssueIds?: ReadonlySet<string> } = {}
): Promise<Result<SerializedPlanPhase>> {
  const resolved = await resolvePhase(
    organizationId,
    projectRef,
    planId,
    phaseId
  )
  if (resolved.error) return resolved
  if (resolved.data.planStatus === 'completed') {
    return { data: null, error: getError('plan/completed') }
  }
  const unique = [...new Set(issueIds)]
  const linkError = await validateIssueLinks(
    resolved.data.tenantId,
    resolved.data.projectId,
    unique,
    options.readableIssueIds
  )
  if (linkError) return { data: null, error: linkError }
  const updated = await repository.addPhaseIssues(
    resolved.data.tenantId,
    resolved.data.planId,
    resolved.data.phase.id,
    unique,
    toDbUnixSeconds(nowUnixSeconds())
  )
  if (updated.status === 'completed-run') {
    return { data: null, error: getError('plan/completed') }
  }
  const counts = await repository.countBriefsByPhase(resolved.data.tenantId, [
    updated.row.id,
  ])
  return {
    data: serializePhase(updated.row, counts.get(updated.row.id)),
    error: null,
  }
}

/** Notes are append-only: this module exposes no update or delete. */
export async function addNote(
  organizationId: string,
  projectRef: string,
  planId: string,
  phaseId: string,
  input: PhaseNoteCreateInput,
  options?: { actorUserId?: string | null }
): Promise<Result<SerializedPhaseNote>> {
  const resolved = await resolvePhase(
    organizationId,
    projectRef,
    planId,
    phaseId
  )
  if (resolved.error) return resolved
  const { tenantId, projectId } = resolved.data
  if (resolved.data.planStatus === 'completed') {
    return { data: null, error: getError('plan/completed') }
  }
  if (input.issueId) {
    const linkError = await validateIssueLinks(tenantId, projectId, [
      input.issueId,
    ])
    if (linkError) return { data: null, error: linkError }
  }
  const invalidAuthor = await validateExecutionAuthor(
    organizationId,
    projectId,
    null,
    input.authorExecutionId
  )
  if (invalidAuthor) return { data: null, error: invalidAuthor }
  const created = await repository.createNote({
    id: generateId('phaseNote'),
    tenantId,
    planId: resolved.data.planId,
    phaseId: resolved.data.phase.id,
    briefId: input.briefId ?? null,
    briefRevisionId: input.briefRevisionId ?? null,
    briefRevision: input.briefRevision ?? null,
    kind: input.kind,
    bodyMarkdown: input.bodyMarkdown,
    issueId: input.issueId ?? null,
    authorExecutionId: input.authorExecutionId ?? null,
    authorUserId: options?.actorUserId ?? input.authorUserId ?? null,
    createdAt: toDbUnixSeconds(nowUnixSeconds()),
  })
  if (created.status === 'completed-run') {
    return { data: null, error: getError('plan/completed') }
  }
  if (created.status === 'invalid-brief' || created.status === 'invalid-revision') {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: created.status === 'invalid-brief' ? 'briefId' : 'briefRevisionId',
        description:
          created.status === 'invalid-brief'
            ? 'The Brief must belong to this phase.'
            : 'The revision must belong to that Brief.',
      }),
    }
  }
  return { data: serializeNote(created.row), error: null }
}

/** Marks a blocker note on a phase resolved. */
export async function resolveNote(
  organizationId: string,
  projectRef: string,
  planId: string,
  phaseId: string,
  noteId: string
): Promise<Result<{ id: string; resolved: true }>> {
  const resolved = await resolvePhase(
    organizationId,
    projectRef,
    planId,
    phaseId
  )
  if (resolved.error) return resolved
  if (resolved.data.planStatus === 'completed') {
    return { data: null, error: getError('plan/completed') }
  }
  const outcome = await repository.resolveBlockerNote({
    tenantId: resolved.data.tenantId,
    planId: resolved.data.planId,
    phaseId: resolved.data.phase.id,
    noteId,
    at: toDbUnixSeconds(nowUnixSeconds()),
  })
  if (outcome === 'completed-run')
    return { data: null, error: getError('plan/completed') }
  if (outcome === 'not-found')
    return { data: null, error: getError('projects/not-found') }
  if (outcome === 'not-a-blocker')
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'noteId',
        description: 'Only a blocker note can be resolved.',
      }),
    }
  return { data: { id: noteId, resolved: true }, error: null }
}

/** Newest first. */
export async function listNotes(
  organizationId: string,
  projectRef: string,
  planId: string,
  phaseId: string,
  limit: number = DEFAULT_NOTES_LIMIT
): Promise<Result<SerializedPhaseNote[]>> {
  const resolved = await resolvePhase(
    organizationId,
    projectRef,
    planId,
    phaseId
  )
  if (resolved.error) return resolved
  const rows = await repository.listNotes(
    resolved.data.tenantId,
    resolved.data.phase.id,
    limit
  )
  return { data: rows.map(serializeNote), error: null }
}
