import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as tenants from '../tenants/index.js'
import * as core from './work-structure.service.js'
import * as repository from './milestone-planning.repository.js'
import {
  serializeMilestoneCriterion,
  serializeMilestoneDependency,
  serializeMilestoneSection,
} from './milestone-planning.serializers.js'
import type {
  CreateMilestoneCriterionBody,
  CreateMilestoneDependencyBody,
  CreateMilestoneSectionBody,
  UpdateMilestoneCriterionBody,
  UpdateMilestoneSectionBody,
} from './milestone-planning.schemas.js'

type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

async function context(organizationId: string, milestoneId: string) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return {
      tenant: null,
      milestone: null,
      error: getError('projects/tenant-not-found'),
    }
  const milestone = await core.retrieveMilestone(organizationId, milestoneId)
  if (milestone.error || !milestone.data)
    return {
      tenant: null,
      milestone: null,
      error: milestone.error ?? getError('projects/milestone-not-found'),
    }
  return { tenant, milestone: milestone.data, error: null }
}

export async function retrieveMilestonePlanning(
  organizationId: string,
  milestoneId: string
): Promise<ServiceResult<unknown>> {
  const resolved = await context(organizationId, milestoneId)
  if (resolved.error) return { data: null, error: resolved.error }
  const rows = await repository.listMilestonePlanning(
    resolved.tenant!.id,
    milestoneId
  )
  return {
    data: {
      object: 'projects.milestone-planning',
      milestoneId,
      sections: rows.sections.map(serializeMilestoneSection),
      exitCriteria: rows.exitCriteria.map(serializeMilestoneCriterion),
      dependencies: rows.dependencies.map(serializeMilestoneDependency),
      hasMore: rows.hasMore,
    },
    error: null,
  }
}

export async function createMilestoneSection(
  organizationId: string,
  milestoneId: string,
  body: CreateMilestoneSectionBody
): Promise<ServiceResult<unknown>> {
  const resolved = await context(organizationId, milestoneId)
  if (resolved.error) return { data: null, error: resolved.error }
  if (
    await repository.retrieveMilestoneSectionByKey(
      resolved.tenant!.id,
      milestoneId,
      body.key
    )
  )
    return {
      data: null,
      error: getError('projects/milestone-section-key-taken'),
    }
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  const row = await repository.createMilestoneSection({
    id: generateId('milestoneSection'),
    tenantId: resolved.tenant!.id,
    milestoneId,
    key: body.key,
    title: body.title,
    bodyMarkdown: body.bodyMarkdown,
    position: body.position ?? 0,
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  return { data: serializeMilestoneSection(row), error: null }
}

export async function updateMilestoneSection(
  organizationId: string,
  milestoneId: string,
  sectionId: string,
  body: UpdateMilestoneSectionBody
): Promise<ServiceResult<unknown>> {
  const resolved = await context(organizationId, milestoneId)
  if (resolved.error) return { data: null, error: resolved.error }
  const existing = await repository.retrieveMilestoneSection(
    resolved.tenant!.id,
    milestoneId,
    sectionId
  )
  if (!existing)
    return {
      data: null,
      error: getError('projects/milestone-section-not-found'),
    }
  const row = await repository.updateMilestoneSection(sectionId, {
    ...body,
    updatedAt: toDbUnixSeconds(nowUnixSeconds()),
  })
  return { data: serializeMilestoneSection(row), error: null }
}

export async function deleteMilestoneSection(
  organizationId: string,
  milestoneId: string,
  sectionId: string
): Promise<ServiceResult<{ object: string; id: string; deleted: true }>> {
  const resolved = await context(organizationId, milestoneId)
  if (resolved.error) return { data: null, error: resolved.error }
  const deleted = await repository.deleteMilestoneSection(
    resolved.tenant!.id,
    milestoneId,
    sectionId
  )
  if (!deleted.count)
    return {
      data: null,
      error: getError('projects/milestone-section-not-found'),
    }
  return {
    data: {
      object: 'projects.milestone-section',
      id: sectionId,
      deleted: true,
    },
    error: null,
  }
}

export async function createMilestoneCriterion(
  organizationId: string,
  milestoneId: string,
  body: CreateMilestoneCriterionBody
): Promise<ServiceResult<unknown>> {
  const resolved = await context(organizationId, milestoneId)
  if (resolved.error) return { data: null, error: resolved.error }
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  const row = await repository.createMilestoneCriterion({
    id: generateId('milestoneCriterion'),
    tenantId: resolved.tenant!.id,
    milestoneId,
    description: body.description,
    position: body.position ?? 0,
    status: 'pending',
    verifiedAt: null,
    verifiedByUserId: null,
    verifiedByExecutionId: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  return { data: serializeMilestoneCriterion(row), error: null }
}

export async function updateMilestoneCriterion(
  organizationId: string,
  milestoneId: string,
  criterionId: string,
  body: UpdateMilestoneCriterionBody
): Promise<ServiceResult<unknown>> {
  const resolved = await context(organizationId, milestoneId)
  if (resolved.error) return { data: null, error: resolved.error }
  const existing = await repository.retrieveMilestoneCriterion(
    resolved.tenant!.id,
    milestoneId,
    criterionId
  )
  if (!existing)
    return {
      data: null,
      error: getError('projects/milestone-criterion-not-found'),
    }
  const status = body.status
  const verifiedAt =
    status === undefined
      ? undefined
      : status === 'pending'
        ? null
        : toDbUnixSeconds(nowUnixSeconds())
  const row = await repository.updateMilestoneCriterion(criterionId, {
    ...body,
    ...(verifiedAt === undefined ? {} : { verifiedAt }),
    updatedAt: toDbUnixSeconds(nowUnixSeconds()),
  })
  return { data: serializeMilestoneCriterion(row), error: null }
}

export async function deleteMilestoneCriterion(
  organizationId: string,
  milestoneId: string,
  criterionId: string
): Promise<ServiceResult<{ object: string; id: string; deleted: true }>> {
  const resolved = await context(organizationId, milestoneId)
  if (resolved.error) return { data: null, error: resolved.error }
  const deleted = await repository.deleteMilestoneCriterion(
    resolved.tenant!.id,
    milestoneId,
    criterionId
  )
  if (!deleted.count)
    return {
      data: null,
      error: getError('projects/milestone-criterion-not-found'),
    }
  return {
    data: {
      object: 'projects.milestone-acceptance-criterion',
      id: criterionId,
      deleted: true,
    },
    error: null,
  }
}

export async function createMilestoneDependency(
  organizationId: string,
  milestoneId: string,
  body: CreateMilestoneDependencyBody
): Promise<ServiceResult<unknown>> {
  const [successor, predecessor] = await Promise.all([
    context(organizationId, milestoneId),
    context(organizationId, body.predecessorMilestoneId),
  ])
  if (successor.error) return { data: null, error: successor.error }
  if (predecessor.error) return { data: null, error: predecessor.error }
  if (successor.milestone!.projectId !== predecessor.milestone!.projectId)
    return { data: null, error: getError('projects/milestone-not-found') }
  if (milestoneId === body.predecessorMilestoneId)
    return { data: null, error: getError('projects/dependency-cycle') }
  const tenantId = successor.tenant!.id
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  try {
    const result = await repository.createMilestoneDependencyIfAcyclic({
      id: generateId('milestoneDependency'),
      tenantId,
      predecessorMilestoneId: body.predecessorMilestoneId,
      successorMilestoneId: milestoneId,
      createdAt: timestamp,
    })
    if (result.createsCycle || !result.row)
      return { data: null, error: getError('projects/dependency-cycle') }
    return { data: serializeMilestoneDependency(result.row), error: null }
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'P2002')
      return {
        data: null,
        error: getError('projects/milestone-dependency-exists'),
      }
    throw error
  }
}

export async function deleteMilestoneDependency(
  organizationId: string,
  milestoneId: string,
  dependencyId: string
): Promise<ServiceResult<{ object: string; id: string; deleted: true }>> {
  const resolved = await context(organizationId, milestoneId)
  if (resolved.error) return { data: null, error: resolved.error }
  const existing = await repository.retrieveMilestoneDependency(
    resolved.tenant!.id,
    milestoneId,
    dependencyId
  )
  if (!existing)
    return {
      data: null,
      error: getError('projects/milestone-dependency-not-found'),
    }
  await repository.deleteMilestoneDependency(
    resolved.tenant!.id,
    milestoneId,
    dependencyId
  )
  return {
    data: {
      object: 'projects.milestone-dependency',
      id: dependencyId,
      deleted: true,
    },
    error: null,
  }
}
