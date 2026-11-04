import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as tenants from '../tenants/index.js'
import * as core from './work-structure.service.js'
import * as repository from './goal-planning.repository.js'
import {
  serializeGoalCriterion,
  serializeGoalDependency,
  serializeGoalSection,
} from './goal-planning.serializers.js'
import type {
  CreateGoalCriterionBody,
  CreateGoalDependencyBody,
  CreateGoalSectionBody,
  UpdateGoalCriterionBody,
  UpdateGoalSectionBody,
} from './goal-planning.schemas.js'

type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

async function context(organizationId: string, goalId: string) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return {
      tenant: null,
      goal: null,
      error: getError('projects/tenant-not-found'),
    }
  const goal = await core.retrieveGoal(organizationId, goalId)
  if (goal.error || !goal.data)
    return {
      tenant: null,
      goal: null,
      error: goal.error ?? getError('projects/goal-not-found'),
    }
  return { tenant, goal: goal.data, error: null }
}

export async function retrieveGoalPlanning(
  organizationId: string,
  goalId: string
): Promise<ServiceResult<unknown>> {
  const resolved = await context(organizationId, goalId)
  if (resolved.error) return { data: null, error: resolved.error }
  const rows = await repository.listGoalPlanning(
    resolved.tenant!.id,
    goalId
  )
  return {
    data: {
      object: 'projects.goal-planning',
      goalId,
      sections: rows.sections.map(serializeGoalSection),
      exitCriteria: rows.exitCriteria.map(serializeGoalCriterion),
      dependencies: rows.dependencies.map(serializeGoalDependency),
      hasMore: rows.hasMore,
    },
    error: null,
  }
}

export async function createGoalSection(
  organizationId: string,
  goalId: string,
  body: CreateGoalSectionBody
): Promise<ServiceResult<unknown>> {
  const resolved = await context(organizationId, goalId)
  if (resolved.error) return { data: null, error: resolved.error }
  if (
    await repository.retrieveGoalSectionByKey(
      resolved.tenant!.id,
      goalId,
      body.key
    )
  )
    return {
      data: null,
      error: getError('projects/goal-section-key-taken'),
    }
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  const row = await repository.createGoalSection({
    id: generateId('goalSection'),
    tenantId: resolved.tenant!.id,
    goalId,
    key: body.key,
    title: body.title,
    bodyMarkdown: body.bodyMarkdown,
    position: body.position ?? 0,
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  return { data: serializeGoalSection(row), error: null }
}

export async function updateGoalSection(
  organizationId: string,
  goalId: string,
  sectionId: string,
  body: UpdateGoalSectionBody
): Promise<ServiceResult<unknown>> {
  const resolved = await context(organizationId, goalId)
  if (resolved.error) return { data: null, error: resolved.error }
  const existing = await repository.retrieveGoalSection(
    resolved.tenant!.id,
    goalId,
    sectionId
  )
  if (!existing)
    return {
      data: null,
      error: getError('projects/goal-section-not-found'),
    }
  const row = await repository.updateGoalSection(sectionId, {
    ...body,
    updatedAt: toDbUnixSeconds(nowUnixSeconds()),
  })
  return { data: serializeGoalSection(row), error: null }
}

export async function deleteGoalSection(
  organizationId: string,
  goalId: string,
  sectionId: string
): Promise<ServiceResult<{ object: string; id: string; deleted: true }>> {
  const resolved = await context(organizationId, goalId)
  if (resolved.error) return { data: null, error: resolved.error }
  const deleted = await repository.deleteGoalSection(
    resolved.tenant!.id,
    goalId,
    sectionId
  )
  if (!deleted.count)
    return {
      data: null,
      error: getError('projects/goal-section-not-found'),
    }
  return {
    data: {
      object: 'projects.goal-section',
      id: sectionId,
      deleted: true,
    },
    error: null,
  }
}

export async function createGoalCriterion(
  organizationId: string,
  goalId: string,
  body: CreateGoalCriterionBody
): Promise<ServiceResult<unknown>> {
  const resolved = await context(organizationId, goalId)
  if (resolved.error) return { data: null, error: resolved.error }
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  const row = await repository.createGoalCriterion({
    id: generateId('goalCriterion'),
    tenantId: resolved.tenant!.id,
    goalId,
    description: body.description,
    position: body.position ?? 0,
    status: 'pending',
    verifiedAt: null,
    verifiedByUserId: null,
    verifiedByExecutionId: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  return { data: serializeGoalCriterion(row), error: null }
}

export async function updateGoalCriterion(
  organizationId: string,
  goalId: string,
  criterionId: string,
  body: UpdateGoalCriterionBody
): Promise<ServiceResult<unknown>> {
  const resolved = await context(organizationId, goalId)
  if (resolved.error) return { data: null, error: resolved.error }
  const existing = await repository.retrieveGoalCriterion(
    resolved.tenant!.id,
    goalId,
    criterionId
  )
  if (!existing)
    return {
      data: null,
      error: getError('projects/goal-criterion-not-found'),
    }
  const status = body.status
  const verifiedAt =
    status === undefined
      ? undefined
      : status === 'pending'
        ? null
        : toDbUnixSeconds(nowUnixSeconds())
  const row = await repository.updateGoalCriterion(criterionId, {
    ...body,
    ...(verifiedAt === undefined ? {} : { verifiedAt }),
    updatedAt: toDbUnixSeconds(nowUnixSeconds()),
  })
  return { data: serializeGoalCriterion(row), error: null }
}

export async function deleteGoalCriterion(
  organizationId: string,
  goalId: string,
  criterionId: string
): Promise<ServiceResult<{ object: string; id: string; deleted: true }>> {
  const resolved = await context(organizationId, goalId)
  if (resolved.error) return { data: null, error: resolved.error }
  const deleted = await repository.deleteGoalCriterion(
    resolved.tenant!.id,
    goalId,
    criterionId
  )
  if (!deleted.count)
    return {
      data: null,
      error: getError('projects/goal-criterion-not-found'),
    }
  return {
    data: {
      object: 'projects.goal-acceptance-criterion',
      id: criterionId,
      deleted: true,
    },
    error: null,
  }
}

export async function createGoalDependency(
  organizationId: string,
  goalId: string,
  body: CreateGoalDependencyBody
): Promise<ServiceResult<unknown>> {
  const [successor, predecessor] = await Promise.all([
    context(organizationId, goalId),
    context(organizationId, body.predecessorGoalId),
  ])
  if (successor.error) return { data: null, error: successor.error }
  if (predecessor.error) return { data: null, error: predecessor.error }
  if (successor.goal!.projectId !== predecessor.goal!.projectId)
    return { data: null, error: getError('projects/goal-not-found') }
  if (goalId === body.predecessorGoalId)
    return { data: null, error: getError('projects/dependency-cycle') }
  const tenantId = successor.tenant!.id
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  try {
    const result = await repository.createGoalDependencyIfAcyclic({
      id: generateId('goalDependency'),
      tenantId,
      predecessorGoalId: body.predecessorGoalId,
      successorGoalId: goalId,
      createdAt: timestamp,
    })
    if (result.createsCycle || !result.row)
      return { data: null, error: getError('projects/dependency-cycle') }
    return { data: serializeGoalDependency(result.row), error: null }
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'P2002')
      return {
        data: null,
        error: getError('projects/goal-dependency-exists'),
      }
    throw error
  }
}

export async function deleteGoalDependency(
  organizationId: string,
  goalId: string,
  dependencyId: string
): Promise<ServiceResult<{ object: string; id: string; deleted: true }>> {
  const resolved = await context(organizationId, goalId)
  if (resolved.error) return { data: null, error: resolved.error }
  const existing = await repository.retrieveGoalDependency(
    resolved.tenant!.id,
    goalId,
    dependencyId
  )
  if (!existing)
    return {
      data: null,
      error: getError('projects/goal-dependency-not-found'),
    }
  await repository.deleteGoalDependency(
    resolved.tenant!.id,
    goalId,
    dependencyId
  )
  return {
    data: {
      object: 'projects.goal-dependency',
      id: dependencyId,
      deleted: true,
    },
    error: null,
  }
}
