import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { validateRecordWriting } from '../../platform/record-writing.js'
import {
  nowUnixSeconds,
  nullableToDbUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import {
  buildCustomFieldValueData,
  customFieldOptionKeys,
  missingRequiredFieldKey,
} from '../custom-fields/field-values.js'
import * as issues from '../issues/index.js'
import * as projects from '../projects/index.js'
import * as tenants from '../tenants/index.js'
import * as cyclesRepository from './cycles.repository.js'
import * as presetCustomFields from './preset-custom-fields.repository.js'
import { getWorkStructurePreset, workStructurePresets } from './presets.js'
import * as taskListsRepository from './task-lists.repository.js'
import * as repository from './work-structure.repository.js'
import type {
  CreateCustomFieldBody,
  CreateGoalBody,
  CreateWorkItemTypeBody,
  CreateWorkflowStateBody,
  CustomFieldValueInput,
  DeleteGoalOptions,
  UpdateCustomFieldBody,
  UpdateGoalBody,
  UpdateWorkItemTypeBody,
  UpdateWorkflowStateBody,
} from './work-structure.schemas.js'
import {
  serializeCustomField,
  serializeCustomFieldValue,
  serializeGoal,
  serializeWorkItemType,
  serializeWorkflowState,
  type CustomFieldValueRow,
  type SerializedCustomField,
  type SerializedCustomFieldValue,
  type GoalRow,
  type SerializedGoal,
  type SerializedWorkItemType,
  type SerializedWorkflowState,
} from './work-structure.serializers.js'

export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

async function resolveTenant(organizationId: string) {
  const tenant = await tenants.resolveTenant(organizationId)
  return tenant
    ? { tenant, error: null }
    : { tenant: null, error: getError('projects/tenant-not-found') }
}

function now() {
  return toDbUnixSeconds(nowUnixSeconds())
}

function isWorkflowCategory(value: string): boolean {
  return ['triage', 'backlog', 'unstarted', 'started', 'completed', 'canceled'].includes(
    value
  )
}

const workflowCategories = [
  'triage',
  'backlog',
  'unstarted',
  'started',
  'completed',
  'canceled',
]

function isOptionFieldType(value: string): boolean {
  return value === 'select' || value === 'multi-select'
}

async function hasOwnedTypes(
  tenantId: string,
  typeIds: string[]
): Promise<boolean> {
  const types = await Promise.all(
    typeIds.map((typeId) => repository.retrieveWorkItemType(tenantId, typeId))
  )
  return types.every((type) => type !== null)
}

export async function listWorkItemTypes(
  organizationId: string
): Promise<ServiceResult<SerializedWorkItemType[]>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  return {
    data: (await repository.listWorkItemTypes(resolved.tenant.id)).map(
      serializeWorkItemType
    ),
    error: null,
  }
}

export async function createWorkItemType(
  organizationId: string,
  body: CreateWorkItemTypeBody
): Promise<ServiceResult<SerializedWorkItemType>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  if (await repository.retrieveWorkItemTypeByKey(resolved.tenant.id, body.key))
    return { data: null, error: getError('projects/work-item-type-key-taken') }

  const timestamp = now()
  const existingDefault = await repository.retrieveDefaultWorkItemType(
    resolved.tenant.id
  )
  const isDefault = body.isDefault === true || existingDefault === null
  const data = {
    id: generateId('workItemType'),
    tenantId: resolved.tenant.id,
    key: body.key,
    name: body.name,
    iconKey: body.iconKey,
    color: body.color,
    hierarchyLevel: body.hierarchyLevel,
    description: body.description ?? null,
    isDefault,
    position: body.position ?? 0,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  const row = isDefault
    ? await repository.createDefaultWorkItemType(
        resolved.tenant.id,
        data,
        timestamp
      )
    : await repository.createWorkItemType(data)
  return { data: serializeWorkItemType(row), error: null }
}

export async function retrieveWorkItemType(
  organizationId: string,
  id: string
): Promise<ServiceResult<SerializedWorkItemType>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const row = await repository.retrieveWorkItemType(resolved.tenant.id, id)
  return row
    ? { data: serializeWorkItemType(row), error: null }
    : { data: null, error: getError('projects/work-item-type-not-found') }
}

export async function updateWorkItemType(
  organizationId: string,
  id: string,
  body: UpdateWorkItemTypeBody
): Promise<ServiceResult<SerializedWorkItemType>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const existing = await repository.retrieveWorkItemType(resolved.tenant.id, id)
  if (!existing)
    return { data: null, error: getError('projects/work-item-type-not-found') }
  if (existing.isDefault && body.isDefault === false)
    return {
      data: null,
      error: getError('projects/default-work-item-type-required'),
    }

  const timestamp = now()
  const patch = { ...body, updatedAt: timestamp }
  const row =
    body.isDefault === true && !existing.isDefault
      ? await repository.updateDefaultWorkItemType(
          resolved.tenant.id,
          id,
          patch,
          timestamp
        )
      : await repository.updateWorkItemType(resolved.tenant.id, id, patch)
  return { data: serializeWorkItemType(row), error: null }
}

export async function removeWorkItemType(
  organizationId: string,
  id: string
): Promise<
  ServiceResult<{
    object: 'projects.work-item-type'
    id: string
    deleted: true
  }>
> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const existing = await repository.retrieveWorkItemType(resolved.tenant.id, id)
  if (!existing)
    return { data: null, error: getError('projects/work-item-type-not-found') }
  if (existing.isDefault)
    return {
      data: null,
      error: getError('projects/default-work-item-type-required'),
    }
  if (
    (await repository.countIssuesForWorkItemType(resolved.tenant.id, id)) ||
    (await repository.countProjectsDefaultingToWorkItemType(resolved.tenant.id, id))
  ) return { data: null, error: getError('projects/work-item-type-in-use') }
  await repository.archiveWorkItemType(resolved.tenant.id, id, now())
  return {
    data: { object: 'projects.work-item-type', id, deleted: true },
    error: null,
  }
}

export async function listWorkflowStates(
  organizationId: string,
  teamId?: string
): Promise<ServiceResult<SerializedWorkflowState[]>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const teamStates = teamId
    ? await repository.listWorkflowStates(resolved.tenant.id, teamId)
    : []
  return {
    data: (teamStates.length
      ? teamStates
      : await repository.listWorkflowStates(resolved.tenant.id))
      .sort(
        (a, b) =>
          workflowCategories.indexOf(a.category) -
            workflowCategories.indexOf(b.category) ||
          a.position - b.position ||
          a.key.localeCompare(b.key)
      )
      .map(serializeWorkflowState),
    error: null,
  }
}

/**
 * States visible across the tenant for filters: tenant defaults, plus the
 * states of each Team that customized its workflow (tagged with that Team).
 */
export async function listVisibleWorkflowStates(
  organizationId: string
): Promise<
  ServiceResult<
    (SerializedWorkflowState & { team: { id: string; name: string } | null })[]
  >
> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const { states, teams } = await repository.listAllWorkflowStates(
    resolved.tenant.id
  )
  const teamById = new Map(teams.map((team) => [team.id, team]))
  return {
    data: states
      .sort(
        (a, b) =>
          workflowCategories.indexOf(a.category) -
            workflowCategories.indexOf(b.category) ||
          a.position - b.position ||
          a.key.localeCompare(b.key)
      )
      .map((row) => {
        const team = row.teamId ? teamById.get(row.teamId) : undefined
        return {
          ...serializeWorkflowState(row),
          team: team ? { id: team.id, name: team.name } : null,
        }
      }),
    error: null,
  }
}

/** Team-owned states when the Team customized its workflow, else the tenant defaults. */
export async function listEffectiveWorkflowStates(tenantId: string, teamId?: string | null) {
  if (teamId) {
    const states = await repository.listWorkflowStates(tenantId, teamId)
    if (states.length) return states
  }
  return repository.listWorkflowStates(tenantId)
}

export async function resolveWorkflowStateByKey(tenantId: string, key: string, teamId?: string | null) {
  if (teamId) {
    const states = await repository.listWorkflowStates(tenantId, teamId)
    if (states.length) return states.find((state) => state.key === key) ?? null
  }
  return repository.retrieveWorkflowStateByKey(tenantId, key)
}

export async function resolveDefaultWorkflowState(tenantId: string, teamId?: string | null) {
  if (teamId) {
    const states = await repository.listWorkflowStates(tenantId, teamId)
    if (states.length) return states.find((state) => state.isDefault) ?? null
  }
  return repository.retrieveDefaultWorkflowState(tenantId)
}

export async function resolveWorkItemTypeByKey(tenantId: string, key: string) {
  return repository.retrieveWorkItemTypeByKey(tenantId, key)
}

export async function resolveWorkItemTypeById(tenantId: string, id: string) {
  return repository.retrieveWorkItemType(tenantId, id)
}

export async function resolveDefaultWorkItemType(tenantId: string) {
  return repository.retrieveDefaultWorkItemType(tenantId)
}

export async function resolveGoalById(tenantId: string, id: string) {
  return repository.retrieveGoal(tenantId, id)
}

export async function lockLiveGoal(
  transaction: repository.GoalLockTransaction,
  tenantId: string,
  goalId: string,
  options?: { projectId?: string | null; mode?: repository.GoalLockMode }
) {
  return repository.lockLiveGoal(transaction, tenantId, goalId, options)
}

export async function resolveTaskListById(tenantId: string, id: string) {
  return taskListsRepository.retrieveTaskList(tenantId, id)
}

export async function resolveCycleById(tenantId: string, id: string) {
  return cyclesRepository.retrieveCycle(tenantId, id)
}

export async function isTeamCycleEnabled(tenantId: string, teamId: string) {
  return cyclesRepository.isTeamCycleEnabled(tenantId, teamId)
}

export async function createWorkflowState(
  organizationId: string,
  body: CreateWorkflowStateBody
): Promise<ServiceResult<SerializedWorkflowState>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  if (!isWorkflowCategory(body.category))
    return { data: null, error: getError('projects/invalid-request') }
  if (await repository.retrieveWorkflowStateByKey(resolved.tenant.id, body.key))
    return { data: null, error: getError('projects/workflow-state-key-taken') }

  const timestamp = now()
  const existingDefault = await repository.retrieveDefaultWorkflowState(
    resolved.tenant.id
  )
  const isDefault = body.isDefault === true || existingDefault === null
  const data = {
    id: generateId('workflowState'),
    tenantId: resolved.tenant.id,
    key: body.key,
    name: body.name,
    category: body.category,
    color: body.color,
    description: body.description ?? null,
    isDefault,
    position: body.position ?? 0,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  const row = isDefault
    ? await repository.createDefaultWorkflowState(
        resolved.tenant.id,
        data,
        timestamp
      )
    : await repository.createWorkflowState(data)
  return { data: serializeWorkflowState(row), error: null }
}

export async function reorderWorkflowStates(
  organizationId: string,
  stateIds: readonly string[]
): Promise<ServiceResult<SerializedWorkflowState[]>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  try {
    const rows = await repository.reorderWorkflowStates(
      resolved.tenant.id,
      stateIds,
      workflowCategories,
      now()
    )
    return rows
      ? { data: rows.map(serializeWorkflowState), error: null }
      : {
          data: null,
          error: getError('projects/workflow-state-order-conflict'),
        }
  } catch (error) {
    if (
      error &&
      typeof error === 'object' &&
      'code' in error &&
      (error.code === 'P2034' || error.code === 'P2025')
    )
      return {
        data: null,
        error: getError('projects/workflow-state-order-conflict'),
      }
    throw error
  }
}

export async function retrieveWorkflowState(
  organizationId: string,
  id: string
): Promise<ServiceResult<SerializedWorkflowState>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const row = await repository.retrieveWorkflowState(resolved.tenant.id, id)
  return row
    ? { data: serializeWorkflowState(row), error: null }
    : { data: null, error: getError('projects/workflow-state-not-found') }
}

export async function updateWorkflowState(
  organizationId: string,
  id: string,
  body: UpdateWorkflowStateBody
): Promise<ServiceResult<SerializedWorkflowState>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const existing = await repository.retrieveWorkflowState(
    resolved.tenant.id,
    id
  )
  if (!existing || existing.teamId != null)
    return { data: null, error: getError('projects/workflow-state-not-found') }
  if (body.category !== undefined && !isWorkflowCategory(body.category))
    return { data: null, error: getError('projects/invalid-request') }
  if (existing.isDefault && body.isDefault === false)
    return {
      data: null,
      error: getError('projects/default-workflow-state-required'),
    }

  const timestamp = now()
  const patch = { ...body, updatedAt: timestamp }
  const row =
    body.isDefault === true && !existing.isDefault
      ? await repository.updateDefaultWorkflowState(
          resolved.tenant.id,
          id,
          patch,
          timestamp
        )
      : await repository.updateWorkflowState(resolved.tenant.id, id, patch)
  return { data: serializeWorkflowState(row), error: null }
}

export async function removeWorkflowState(
  organizationId: string,
  id: string
): Promise<
  ServiceResult<{
    object: 'projects.workflow-state'
    id: string
    deleted: true
  }>
> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const existing = await repository.retrieveWorkflowState(
    resolved.tenant.id,
    id
  )
  if (!existing || existing.teamId != null)
    return { data: null, error: getError('projects/workflow-state-not-found') }
  if (existing.isDefault)
    return {
      data: null,
      error: getError('projects/default-workflow-state-required'),
    }
  if ((await repository.countActiveWorkflowStates(resolved.tenant.id)) <= 1)
    return { data: null, error: getError('projects/workflow-state-required') }
  if (await repository.countIssuesForWorkflowState(resolved.tenant.id, id))
    return { data: null, error: getError('projects/workflow-state-in-use') }
  await repository.archiveWorkflowState(resolved.tenant.id, id, now())
  return {
    data: { object: 'projects.workflow-state', id, deleted: true },
    error: null,
  }
}

async function resolveProject(tenantId: string, projectId: string) {
  const project = await projects.resolveProject(tenantId, projectId)
  return project
    ? { project, error: null }
    : { project: null, error: getError('projects/project-not-found') }
}

export async function listGoals(
  organizationId: string,
  projectId: string,
  status?: string,
  q?: string,
  ownership?: { teamId?: string; ownerUserId?: string }
): Promise<ServiceResult<SerializedGoal[]>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const project = await resolveProject(resolved.tenant.id, projectId)
  if (project.error) return { data: null, error: project.error }
  return {
    data: (
      await repository.listGoals(
        resolved.tenant.id,
        project.project.id,
        status,
        q,
        ownership
      )
    ).map(serializeGoal),
    error: null,
  }
}

async function isValidParentGoal(
  client: repository.WorkStructureTransaction,
  tenantId: string,
  projectId: string,
  parentGoalId: string,
  goalId?: string
) {
  if (parentGoalId === goalId) return false
  const parent = await repository.retrieveGoal(tenantId, parentGoalId, client)
  if (!parent || parent.projectId !== projectId || parent.parentGoalId !== null)
    return false
  return (
    goalId === undefined ||
    !(await repository.hasChildGoals(client, tenantId, projectId, goalId))
  )
}

export async function createGoal(
  organizationId: string,
  body: CreateGoalBody
): Promise<ServiceResult<SerializedGoal>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const project = await resolveProject(resolved.tenant.id, body.projectId)
  if (project.error) return { data: null, error: project.error }
  const writing = validateRecordWriting('goal', { ...body, title: body.name })
  if (writing.error) return { data: null, error: writing.error }
  if (
    await repository.retrieveGoalByKey(
      resolved.tenant.id,
      project.project.id,
      body.key
    )
  )
    return { data: null, error: getError('projects/goal-key-taken') }
  if (body.teamId && !(await repository.isGoalTeamAvailable(
    resolved.tenant.id, project.project.id, body.teamId
  ))) return { data: null, error: getError('projects/team-not-in-project', {
    param: 'teamId',
    description: 'Choose an active open Team associated with this Project.',
  }) }
  const timestamp = now()
  const data = {
    id: generateId('goal'),
    tenantId: resolved.tenant.id,
    projectId: project.project.id,
    parentGoalId: body.parentGoalId ?? null,
    key: body.key,
    name: body.name,
    summary: body.summary?.trim() || null,
    description: body.description ?? null,
    status: body.status ?? 'open',
    ...(body.teamId ? { teamId: body.teamId } : {}),
    ...(body.ownerUserId ? { ownerUserId: body.ownerUserId } : {}),
    startDate: nullableToDbUnixSeconds(body.startDate),
    targetDate: nullableToDbUnixSeconds(body.targetDate),
    position: body.position ?? 0,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  const parentGoalId = data.parentGoalId
  if (parentGoalId === null)
    return {
      data: {
        ...serializeGoal(await repository.createGoal(data)),
        ...writing.fields,
      },
      error: null,
    }

  return repository.transaction(async ({ client }) => {
    await repository.lockGoalHierarchy(client, data.projectId)
    if (
      !(await isValidParentGoal(client, data.tenantId, data.projectId, parentGoalId))
    )
      return { data: null, error: getError('projects/invalid-parent-goal') }
    const row = await repository.createGoal(data, client)
    return { data: { ...serializeGoal(row), ...writing.fields }, error: null }
  })
}

function goalKeyFromName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return /^[a-z]/.test(slug) ? slug : `goal-${slug}`.replace(/-+$/, '')
}

/**
 * Finds a live Goal in the Project by name (case-insensitive), or creates it.
 * Used by importers that carry milestone names, not Goal ids.
 */
export async function findOrCreateGoalByName(
  organizationId: string,
  projectIdOrKey: string,
  name: string
): Promise<ServiceResult<SerializedGoal>> {
  const trimmed = name.trim().slice(0, 100)
  if (trimmed === '')
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: 'Goal name is required.',
      }),
    }
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const project = await resolveProject(resolved.tenant.id, projectIdOrKey)
  if (project.error) return { data: null, error: project.error }
  const existing = (
    await repository.listGoals(resolved.tenant.id, project.project.id)
  ).find((goal) => goal.name.toLowerCase() === trimmed.toLowerCase())
  if (existing) return { data: serializeGoal(existing), error: null }
  const base = goalKeyFromName(trimmed).slice(0, 60) || 'goal'
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const created = await createGoal(organizationId, {
      projectId: project.project.id,
      key: attempt === 0 ? base : `${base}-${attempt + 1}`,
      name: trimmed,
    })
    if (created.error?.code !== 'projects/goal-key-taken') return created
  }
  return { data: null, error: getError('projects/goal-key-taken') }
}

export async function retrieveGoal(
  organizationId: string,
  id: string
): Promise<ServiceResult<SerializedGoal>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const row = id.startsWith('ms_')
    ? await repository.retrieveGoal(resolved.tenant.id, id)
    : await repository.retrieveGoalByKey(
        resolved.tenant.id,
        null,
        id.trim()
      )
  return row
    ? { data: serializeGoal(row), error: null }
    : { data: null, error: getError('projects/goal-not-found') }
}

export async function updateGoal(
  organizationId: string,
  id: string,
  body: UpdateGoalBody,
  options?: { client?: repository.WorkStructureTransaction; dryRun?: boolean }
): Promise<ServiceResult<SerializedGoal>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const tenantId = resolved.tenant.id
  const existing = await repository.retrieveGoal(tenantId, id, options?.client)
  if (!existing)
    return { data: null, error: getError('projects/goal-not-found') }
  if (body.teamId && !(await repository.isGoalTeamAvailable(
    tenantId, existing.projectId, body.teamId, options?.client
  ))) return { data: null, error: getError('projects/team-not-in-project', {
    param: 'teamId',
    description: 'Choose an active open Team associated with this Project.',
  }) }
  const writing = validateRecordWriting('goal', { ...body, title: body.name })
  if (writing.error) return { data: null, error: writing.error }
  const timestamp = now()
  const updateData = {
    ...body,
    ...(body.summary === undefined
      ? {}
      : { summary: body.summary?.trim() || null }),
    startDate:
      body.startDate === undefined
        ? undefined
        : nullableToDbUnixSeconds(body.startDate),
    targetDate:
      body.targetDate === undefined
        ? undefined
        : nullableToDbUnixSeconds(body.targetDate),
    completedAt:
      body.status === 'completed'
        ? timestamp
        : body.status === 'open'
          ? null
          : undefined,
    updatedAt: timestamp,
  }
  const persist = async (
    client?: repository.WorkStructureTransaction,
    previous = existing
  ) => {
    const row = options?.dryRun
      ? {
          ...previous,
          ...Object.fromEntries(
            Object.entries(updateData).filter(([key, value]) => key !== 'updatedAt' && value !== undefined)
          ),
        }
      : await repository.updateGoal(tenantId, id, updateData, client)
    return { data: { ...serializeGoal(row), ...writing.fields }, error: null }
  }

  const { parentGoalId } = body
  if (parentGoalId === undefined) return persist(options?.client)

  const projectId = existing.projectId
  const updateHierarchy = async (
    client: repository.WorkStructureTransaction
  ) => {
    await repository.lockGoalHierarchy(client, projectId)
    const current = await repository.retrieveGoal(tenantId, id, client)
    if (!current)
      return { data: null, error: getError('projects/goal-not-found') }
    if (
      parentGoalId !== null &&
      !(await isValidParentGoal(client, tenantId, projectId, parentGoalId, id))
    )
      return { data: null, error: getError('projects/invalid-parent-goal') }
    return persist(client, current)
  }
  return options?.client
    ? updateHierarchy(options.client)
    : repository.transaction(({ client }) => updateHierarchy(client))
}

export async function removeGoal(
  organizationId: string,
  id: string,
  options: DeleteGoalOptions = {}
): Promise<
  ServiceResult<{
    object: 'projects.goal'
    id: string
    deleted: true
    clearedIssueCount: number
  }>
> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const goal = await repository.retrieveGoal(resolved.tenant.id, id)
  if (!goal)
    return { data: null, error: getError('projects/goal-not-found') }
  const outcome = await repository.deleteGoal(
    resolved.tenant.id,
    goal.projectId,
    id,
    now(),
    options
  )
  switch (outcome.status) {
    case 'not-found':
      return { data: null, error: getError('projects/goal-not-found') }
    case 'has-issues':
      return {
        data: null,
        error: getError('projects/goal-has-issues', {
          ...(outcome.issueCount === 1
            ? {
                message:
                  'This Goal still has 1 live Issue. Clear its Goal first, or pass clearIssues: true to clear it and delete the Goal.',
              }
            : { params: { issueCount: outcome.issueCount } }),
          details: { issueCount: outcome.issueCount },
        }),
      }
    case 'deleted':
      return {
        data: {
          object: 'projects.goal',
          id,
          deleted: true,
          clearedIssueCount: outcome.clearedIssueCount,
        },
        error: null,
      }
    default: {
      const unexpected: never = outcome
      throw new Error(
        `Unexpected deleteGoal repository outcome: ${JSON.stringify(unexpected)}`
      )
    }
  }
}

export async function listCustomFields(
  organizationId: string
): Promise<ServiceResult<SerializedCustomField[]>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  return {
    data: (await repository.listCustomFields(resolved.tenant.id)).map(
      serializeCustomField
    ),
    error: null,
  }
}

export async function createCustomField(
  organizationId: string,
  body: CreateCustomFieldBody
): Promise<ServiceResult<SerializedCustomField>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  if (await repository.retrieveCustomFieldByKey(resolved.tenant.id, body.key))
    return { data: null, error: getError('projects/custom-field-key-taken') }
  if (!(await hasOwnedTypes(resolved.tenant.id, body.typeIds ?? [])))
    return { data: null, error: getError('projects/invalid-request') }
  const timestamp = now()
  const row = await repository.createCustomField(
    {
      id: generateId('customField'),
      tenantId: resolved.tenant.id,
      key: body.key,
      label: body.label,
      fieldType: body.fieldType,
      options: body.options ?? undefined,
      required: body.required ?? false,
      description: body.description ?? null,
      position: body.position ?? 0,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    body.typeIds ?? []
  )
  return { data: serializeCustomField(row), error: null }
}

export async function retrieveCustomField(
  organizationId: string,
  id: string
): Promise<ServiceResult<SerializedCustomField>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const row = await repository.retrieveCustomField(resolved.tenant.id, id)
  return row
    ? { data: serializeCustomField(row), error: null }
    : { data: null, error: getError('projects/custom-field-not-found') }
}

export async function updateCustomField(
  organizationId: string,
  id: string,
  body: UpdateCustomFieldBody
): Promise<ServiceResult<SerializedCustomField>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const existing = await repository.retrieveCustomField(resolved.tenant.id, id)
  if (!existing)
    return { data: null, error: getError('projects/custom-field-not-found') }
  if (
    body.typeIds !== undefined &&
    !(await hasOwnedTypes(resolved.tenant.id, body.typeIds))
  )
    return { data: null, error: getError('projects/invalid-request') }

  const nextFieldType = body.fieldType ?? existing.fieldType
  const wasOptionField = isOptionFieldType(existing.fieldType)
  const willBeOptionField = isOptionFieldType(nextFieldType)
  const nextOptions = body.options ?? existing.options

  if (wasOptionField && !willBeOptionField)
    return { data: null, error: getError('projects/invalid-request') }
  if (willBeOptionField && customFieldOptionKeys(nextOptions).length === 0)
    return { data: null, error: getError('projects/invalid-request') }
  if (!willBeOptionField && body.options !== undefined)
    return { data: null, error: getError('projects/invalid-request') }

  const row = await repository.updateCustomField(
    resolved.tenant.id,
    id,
    {
      label: body.label,
      fieldType: body.fieldType,
      options: body.options,
      required: body.required,
      description: body.description,
      position: body.position,
      updatedAt: now(),
    },
    body.typeIds
  )
  return { data: serializeCustomField(row), error: null }
}

export async function removeCustomField(
  organizationId: string,
  id: string
): Promise<
  ServiceResult<{ object: 'projects.custom-field'; id: string; deleted: true }>
> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  if (!(await repository.retrieveCustomField(resolved.tenant.id, id)))
    return { data: null, error: getError('projects/custom-field-not-found') }
  await repository.archiveCustomField(resolved.tenant.id, id, now())
  return {
    data: { object: 'projects.custom-field', id, deleted: true },
    error: null,
  }
}

function appliesToWorkItemType(
  field: { types?: Array<{ typeId: string }> },
  workItemTypeId: string
) {
  const typeIds = field.types?.map((type) => type.typeId) ?? []
  return typeIds.length === 0 || typeIds.includes(workItemTypeId)
}

export async function validateIssueCustomFieldValues(
  tenantId: string,
  workItemTypeId: string,
  inputs: CustomFieldValueInput[],
  issueId?: string
): Promise<ServiceResult<null>> {
  const fields = await repository.listCustomFields(tenantId)
  const fieldsById = new Map(fields.map((field) => [field.id, field]))
  const inputByFieldId = new Map<string, CustomFieldValueInput>()

  for (const input of inputs) {
    if (inputByFieldId.has(input.fieldId))
      return { data: null, error: getError('projects/invalid-request') }
    const field = fieldsById.get(input.fieldId)
    if (!field)
      return { data: null, error: getError('projects/custom-field-not-found') }
    if (!appliesToWorkItemType(field, workItemTypeId))
      return { data: null, error: getError('projects/invalid-request') }
    const parsed = buildCustomFieldValueData(field, input.value)
    if (parsed.error) return { data: null, error: parsed.error }
    inputByFieldId.set(input.fieldId, input)
  }

  const existingFieldIds = new Set<string>()
  if (issueId) {
    const existingValues = await repository.listCustomFieldValues(
      tenantId,
      issueId
    )
    for (const value of existingValues) existingFieldIds.add(value.fieldId)
  }

  const missingKey = missingRequiredFieldKey(
    fields.filter((field) => appliesToWorkItemType(field, workItemTypeId)),
    inputs,
    existingFieldIds
  )
  if (missingKey)
    return {
      data: null,
      error: getError('projects/required-custom-field-missing', {
        param: missingKey,
      }),
    }

  return { data: null, error: null }
}

export async function setCustomFieldValueForTenant(
  tenantId: string,
  issueId: string,
  input: CustomFieldValueInput,
  updatedBy?: string | null,
  transaction?: repository.WorkStructureTransaction
): Promise<ServiceResult<SerializedCustomFieldValue | null>> {
  const field = await repository.retrieveCustomField(
    tenantId,
    input.fieldId,
    transaction
  )
  if (!field)
    return { data: null, error: getError('projects/custom-field-not-found') }
  const parsed = buildCustomFieldValueData(field, input.value)
  if (parsed.error) return { data: null, error: parsed.error }
  if (!parsed.data) {
    await repository.clearCustomFieldValue(
      tenantId,
      issueId,
      field.id,
      transaction
    )
    return { data: null, error: null }
  }
  const timestamp = now()
  const row = await repository.upsertCustomFieldValue(
    {
      id: generateId('customFieldValue'),
      tenantId,
      issueId,
      fieldId: field.id,
      ...parsed.data,
      updatedBy: updatedBy ?? null,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    transaction
  )
  return {
    data: serializeCustomFieldValue(row as CustomFieldValueRow),
    error: null,
  }
}

export async function listCustomFieldValuesForTenant(
  tenantId: string,
  issueId: string,
  transaction?: repository.WorkStructureTransaction
) {
  return (
    await repository.listCustomFieldValues(tenantId, issueId, transaction)
  ).map((row) => serializeCustomFieldValue(row as CustomFieldValueRow))
}

export async function getIssueStructure(
  tenantId: string,
  issue: {
    status: string
    workflowStateId: string | null
    teamId?: string | null
    typeKey: string
    workItemTypeId: string | null
    goalId: string | null
    id: string
  }
) {
  const [state, type, goal, customFieldRows] = await Promise.all([
    issue.workflowStateId
      ? repository.retrieveWorkflowState(tenantId, issue.workflowStateId)
      : resolveWorkflowStateByKey(tenantId, issue.status, issue.teamId),
    issue.workItemTypeId
      ? repository.retrieveWorkItemType(tenantId, issue.workItemTypeId)
      : repository.retrieveWorkItemTypeByKey(tenantId, issue.typeKey),
    issue.goalId ? repository.retrieveGoal(tenantId, issue.goalId) : null,
    repository.listCustomFieldValues(tenantId, issue.id),
  ])
  const customFields = customFieldRows
    .filter((row) => !type || appliesToWorkItemType(row.field, type.id))
    .map((row) => serializeCustomFieldValue(row as CustomFieldValueRow))
  return {
    state: state ? serializeWorkflowState(state) : null,
    type: type ? serializeWorkItemType(type) : null,
    goal: goal ? serializeGoal(goal) : null,
    customFields,
  }
}

export async function setCustomFieldValuesForTenant(
  tenantId: string,
  issueId: string,
  inputs: CustomFieldValueInput[],
  updatedBy?: string | null,
  transaction?: repository.WorkStructureTransaction
): Promise<ServiceResult<SerializedCustomFieldValue[]>> {
  const values: SerializedCustomFieldValue[] = []
  for (const input of inputs) {
    const result = await setCustomFieldValueForTenant(
      tenantId,
      issueId,
      input,
      updatedBy,
      transaction
    )
    if (result.error) return { data: null, error: result.error }
    if (result.data) values.push(result.data)
  }
  return { data: values, error: null }
}

export async function pruneCustomFieldValuesForWorkItemType(
  tenantId: string,
  issueId: string,
  workItemTypeId: string,
  transaction?: repository.WorkStructureTransaction
): Promise<void> {
  const [fields, values] = await Promise.all([
    repository.listCustomFields(tenantId, transaction),
    repository.listCustomFieldValues(tenantId, issueId, transaction),
  ])
  const fieldsById = new Map(fields.map((field) => [field.id, field]))
  for (const value of values) {
    const field = fieldsById.get(value.fieldId)
    if (field && !appliesToWorkItemType(field, workItemTypeId))
      await repository.clearCustomFieldValue(
        tenantId,
        issueId,
        value.fieldId,
        transaction
      )
  }
}

export async function validateCustomFieldValues(
  tenantId: string,
  inputs: CustomFieldValueInput[]
): Promise<ServiceResult<null>> {
  for (const input of inputs) {
    const field = await repository.retrieveCustomField(tenantId, input.fieldId)
    if (!field)
      return { data: null, error: getError('projects/custom-field-not-found') }
    const parsed = buildCustomFieldValueData(field, input.value)
    if (parsed.error) return { data: null, error: parsed.error }
  }
  return { data: null, error: null }
}

export async function resolveIssueForCustomFields(
  organizationId: string,
  issueRef: string
): Promise<ServiceResult<SerializedCustomFieldValue[]>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const issue = await issues.resolveIssue(resolved.tenant.id, issueRef)
  if (!issue || issue.deletedAt !== null)
    return { data: null, error: getError('projects/issue-not-found') }
  const structure = await getIssueStructure(resolved.tenant.id, issue)
  return { data: structure.customFields, error: null }
}

async function resolveIssueWorkItemType(
  tenantId: string,
  issue: { workItemTypeId: string | null; typeKey: string }
) {
  return issue.workItemTypeId
    ? repository.retrieveWorkItemType(tenantId, issue.workItemTypeId)
    : repository.retrieveWorkItemTypeByKey(tenantId, issue.typeKey)
}

export async function setCustomFieldValue(
  organizationId: string,
  issueRef: string,
  input: CustomFieldValueInput & { updatedBy?: string | null }
): Promise<ServiceResult<SerializedCustomFieldValue | null>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const issue = await issues.resolveIssue(resolved.tenant.id, issueRef)
  if (!issue || issue.deletedAt !== null)
    return { data: null, error: getError('projects/issue-not-found') }
  const type = await resolveIssueWorkItemType(resolved.tenant.id, issue)
  if (!type)
    return { data: null, error: getError('projects/work-item-type-not-found') }
  const validation = await validateIssueCustomFieldValues(
    resolved.tenant.id,
    type.id,
    [input],
    issue.id
  )
  if (validation.error) return { data: null, error: validation.error }
  return setCustomFieldValueForTenant(
    resolved.tenant.id,
    issue.id,
    input,
    input.updatedBy
  )
}

export async function clearCustomFieldValue(
  organizationId: string,
  issueRef: string,
  fieldId: string
): Promise<
  ServiceResult<{
    object: 'projects.custom-field-value'
    id: string
    deleted: true
  }>
> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const issue = await issues.resolveIssue(resolved.tenant.id, issueRef)
  if (!issue || issue.deletedAt !== null)
    return { data: null, error: getError('projects/issue-not-found') }
  const type = await resolveIssueWorkItemType(resolved.tenant.id, issue)
  if (!type)
    return { data: null, error: getError('projects/work-item-type-not-found') }
  const validation = await validateIssueCustomFieldValues(
    resolved.tenant.id,
    type.id,
    [{ fieldId, value: null }],
    issue.id
  )
  if (validation.error) return { data: null, error: validation.error }
  await repository.clearCustomFieldValue(resolved.tenant.id, issue.id, fieldId)
  return {
    data: { object: 'projects.custom-field-value', id: fieldId, deleted: true },
    error: null,
  }
}

/** Adds a preset's custom fields inside the caller's transaction. */
export function seedPresetCustomFields(
  ...args: Parameters<typeof presetCustomFields.seedPresetCustomFields>
) {
  return presetCustomFields.seedPresetCustomFields(...args)
}

export async function seedPreset(
  tenantId: string,
  key: string
): Promise<ServiceResult<null>> {
  const preset = getWorkStructurePreset(key)
  if (!preset)
    return { data: null, error: getError('projects/preset-not-found') }
  await repository.seedPreset(tenantId, preset)
  return { data: null, error: null }
}

export function listPresets() {
  return workStructurePresets
}

export async function applyPreset(
  organizationId: string,
  key: string
): Promise<ServiceResult<null>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const result = await seedPreset(resolved.tenant.id, key)
  if (result.error) return result
  await tenants.setPresetKey(resolved.tenant.id, key)
  return { data: null, error: null }
}

export async function listVisibleGoals(
  organizationId: string,
  projectIdOrKey: string,
  query: { limit?: number; starting_after?: string }
): Promise<ServiceResult<GoalRow[]>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const project = await resolveProject(resolved.tenant.id, projectIdOrKey)
  if (project.error) return { data: null, error: project.error }

  const limit = Math.min(Math.max(query.limit ?? 25, 1), 100)
  const rows = await repository.listVisibleGoals(
    resolved.tenant.id,
    project.project.id,
    { limit, startingAfter: query.starting_after }
  )
  return { data: rows as GoalRow[], error: null }
}

export async function retrieveVisibleGoal(
  organizationId: string,
  projectId: string,
  id: string
): Promise<ServiceResult<GoalRow>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const row = await repository.retrieveGoal(resolved.tenant.id, id)
  if (!row || row.projectId !== projectId || !(row as GoalRow).clientVisible)
    return { data: null, error: getError('projects/goal-not-found') }
  return { data: row as GoalRow, error: null }
}

export async function setGoalVisibility(
  organizationId: string,
  id: string,
  clientVisible: boolean
): Promise<
  ServiceResult<{ object: string; id: string; clientVisible: boolean }>
> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const existing = await repository.retrieveGoal(resolved.tenant.id, id)
  if (!existing)
    return { data: null, error: getError('projects/goal-not-found') }
  const updated = await repository.setGoalVisibility(
    existing.id,
    clientVisible,
    now()
  )
  return {
    data: {
      object: 'projects.goal',
      id: updated.id,
      clientVisible: (updated as GoalRow).clientVisible,
    },
    error: null,
  }
}
