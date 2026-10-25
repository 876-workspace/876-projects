import { getError } from '../../http/errors.js'
import * as projects from '../projects/index.js'
import * as tenants from '../tenants/index.js'
import * as repository from './software.repository.js'

export async function overview(organizationId: string, projectRef: string) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  if (!(await repository.moduleEnabled(tenant.id)))
    return { data: null, error: getError('projects/software-disabled') }
  const scope = { tenantId: tenant.id, projectId: project.id }
  const [
    kinds,
    areas,
    recent,
    staleBindings,
    orphanedBindings,
    proposedEntities,
    pendingRuns,
  ] = await Promise.all([
    repository.countEntitiesByKind(scope.tenantId, scope.projectId),
    repository.listAreaEntities(scope.tenantId, scope.projectId),
    repository.listRecentRunEntityLinks(scope.tenantId, scope.projectId),
    repository.countAttentionBindingLinks(scope.tenantId, scope.projectId),
    repository.countOrphanedBindings(scope.tenantId, scope.projectId),
    repository.countProposedEntities(scope.tenantId, scope.projectId),
    repository.countAttentionDocRuns(scope.tenantId, scope.projectId),
  ])
  const recentEntities = [
    ...new Map(recent.map((link) => [link.entity.id, link.entity])).values(),
  ].slice(0, 8)
  return {
    data: {
      object: 'projects.software-overview' as const,
      project: {
        id: project.id,
        name: project.name,
        description: project.description,
      },
      totalEntities: kinds.reduce((sum, item) => sum + item._count._all, 0),
      kinds: kinds.map((item) => ({
        kind: item.kind,
        count: item._count._all,
      })),
      areas,
      recent: recentEntities,
      needsAttention: {
        staleBindings,
        orphanedBindings,
        proposedEntities,
        pendingRuns,
      },
    },
    error: null,
  }
}
