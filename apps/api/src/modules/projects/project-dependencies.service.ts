import { prisma } from '../../db/index.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import {
  evaluateProjectAccess,
  getAccessibleProjectScope,
  type KnowledgeActor,
} from '../software/project-access.js'
import * as tenants from '../tenants/index.js'
import { recordProjectEvents, type ProjectActor } from './project-activity.js'
import * as repository from './project-dependencies.repository.js'
import type { AddProjectDependencyInput } from './project-dependencies.schemas.js'
import {
  serializeProjectDependency,
  type SerializedProjectDependency,
} from './project-dependencies.serializers.js'
import * as projectsRepo from './projects.repository.js'

export type ServiceResult<T> =
  | { data: T; error: null }
  | { data: null; error: ProjectsError }

async function checkProjectAccess(
  project: { id: string; tenantId: string; visibility?: string },
  caller: KnowledgeActor | undefined,
  access: 'read' | 'write'
): Promise<ProjectsError | null> {
  if (!caller) return null
  const scopeRow = {
    id: project.id,
    tenantId: project.tenantId,
    visibility: project.visibility ?? 'organization',
  }
  const decision = await evaluateProjectAccess(scopeRow, caller, access)
  return decision.allowed ? null : decision.error
}

export async function listDependencies(
  organizationId: string,
  projectId: string,
  caller?: KnowledgeActor
): Promise<
  ServiceResult<{
    object: 'projects.project-dependency-list'
    items: SerializedProjectDependency[]
    blockers: SerializedProjectDependency[]
    blocking: SerializedProjectDependency[]
    total: number
  }>
> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }

  const project = await projectsRepo.retrieve(tenant.id, projectId)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  const accessError = await checkProjectAccess(project, caller, 'read')
  if (accessError) return { data: null, error: accessError }

  const { blockers, blocking } = await repository.listDependenciesForProject(
    prisma,
    tenant.id,
    project.id
  )

  const scope =
    caller && (blockers.length > 0 || blocking.length > 0)
      ? await getAccessibleProjectScope(tenant.id, caller)
      : null
  const visibleBlockers =
    scope && !scope.unrestricted
      ? blockers.filter((d) => scope.readableIds.has(d.blockedByProjectId))
      : blockers
  const visibleBlocking =
    scope && !scope.unrestricted
      ? blocking.filter((d) => scope.readableIds.has(d.projectId))
      : blocking

  const serializedBlockers = visibleBlockers.map(serializeProjectDependency)
  const serializedBlocking = visibleBlocking.map(serializeProjectDependency)

  return {
    data: {
      object: 'projects.project-dependency-list',
      items: serializedBlockers,
      blockers: serializedBlockers,
      blocking: serializedBlocking,
      total: serializedBlockers.length,
    },
    error: null,
  }
}

export async function addDependency(
  organizationId: string,
  projectId: string,
  input: AddProjectDependencyInput,
  actor: ProjectActor,
  caller?: KnowledgeActor
): Promise<ServiceResult<SerializedProjectDependency>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }

  if (projectId === input.blockedByProjectId) {
    return {
      data: null,
      error: getError('projects/project-dependency-self-link'),
    }
  }

  const [project, blockerProject] = await Promise.all([
    projectsRepo.retrieve(tenant.id, projectId),
    projectsRepo.retrieve(tenant.id, input.blockedByProjectId),
  ])

  if (!project || !blockerProject) {
    return { data: null, error: getError('projects/project-not-found') }
  }
  const projectError = await checkProjectAccess(project, caller, 'write')
  if (projectError) return { data: null, error: projectError }
  const blockerError = await checkProjectAccess(blockerProject, caller, 'read')
  if (blockerError) return { data: null, error: blockerError }

  const result = await repository.transaction(async (tx) => {
    // Advisory lock serializes concurrent dependency additions for this tenant
    await repository.lockDependencies(tx, tenant.id)

    const existing = await repository.findDependency(
      tx,
      tenant.id,
      project.id,
      blockerProject.id
    )
    if (existing) {
      return {
        data: null,
        error: getError('projects/project-dependency-exists'),
      }
    }

    const cycle = await repository.wouldCreateCycle(
      tx,
      tenant.id,
      project.id,
      blockerProject.id
    )
    if (cycle) {
      return {
        data: null,
        error: getError('projects/project-dependency-cycle'),
      }
    }

    const id = generateId('projectDependency')
    const now = toDbUnixSeconds(nowUnixSeconds())

    const row = await repository.insertDependency(tx, {
      id,
      tenantId: tenant.id,
      projectId: project.id,
      blockedByProjectId: blockerProject.id,
      createdByUserId: actor.type === 'user' ? actor.id : null,
      createdAt: now,
    })

    await recordProjectEvents(tx, {
      tenantId: tenant.id,
      projectId: project.id,
      actor,
      createdAt: now,
      events: [
        {
          type: 'dependency_added',
          to: blockerProject.id,
          metadata: {
            dependencyId: id,
            blockedByProjectId: blockerProject.id,
          },
        },
      ],
    })

    return {
      data: serializeProjectDependency(row),
      error: null,
    }
  })

  return result
}

export async function removeDependency(
  organizationId: string,
  projectId: string,
  dependencyIdOrBlockedBy: string,
  actor: ProjectActor,
  caller?: KnowledgeActor
): Promise<ServiceResult<{ object: 'projects.deleted'; id: string; deleted: true }>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }

  const project = await projectsRepo.retrieve(tenant.id, projectId)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  const accessError = await checkProjectAccess(project, caller, 'write')
  if (accessError) return { data: null, error: accessError }

  const result = await repository.transaction(async (tx) => {
    await repository.lockDependencies(tx, tenant.id)

    let row = await repository.findDependencyById(
      tx,
      tenant.id,
      dependencyIdOrBlockedBy
    )
    if (!row) {
      row = await repository.findDependency(
        tx,
        tenant.id,
        project.id,
        dependencyIdOrBlockedBy
      )
    }

    if (!row || row.projectId !== project.id) {
      return {
        data: null,
        error: getError('projects/project-dependency-not-found'),
      }
    }

    await repository.deleteDependency(tx, tenant.id, row.id)

    const now = toDbUnixSeconds(nowUnixSeconds())
    await recordProjectEvents(tx, {
      tenantId: tenant.id,
      projectId: project.id,
      actor,
      createdAt: now,
      events: [
        {
          type: 'dependency_removed',
          from: row.blockedByProjectId,
          metadata: {
            dependencyId: row.id,
            blockedByProjectId: row.blockedByProjectId,
          },
        },
      ],
    })

    return {
      data: {
        object: 'projects.deleted' as const,
        id: row.id,
        deleted: true as const,
      },
      error: null,
    }
  })

  return result
}
