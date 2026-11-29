import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import * as issues from '../issues/index.js'
import { visibleProjectIds } from '../initiatives/index.js'
import * as projects from '../projects/index.js'
import type { ProjectActor } from '../projects/project-activity.js'
import * as tenants from '../tenants/index.js'
import * as workStructure from '../work-structure/index.js'
import * as deployments from './deployments.repository.js'
import * as repository from './release-intelligence.repository.js'
import * as unitsRepository from './release-units.repository.js'

type Edge = { from: string; to: string }

/**
 * Walks `uses`/`consumes` edges from `rootId` towards consumers, one level per
 * query. Cycle-safe: an entity is expanded once, at its shallowest depth.
 */
export async function walkConsumers(
  rootId: string,
  loadEdges: (toIds: string[]) => Promise<Edge[]>
): Promise<{ depths: Map<string, number>; edges: Edge[] }> {
  const depths = new Map<string, number>([[rootId, 0]])
  const edges: Edge[] = []
  const seenEdges = new Set<string>()
  let frontier = [rootId]
  let depth = 0
  while (frontier.length > 0) {
    depth += 1
    const next: string[] = []
    for (const edge of await loadEdges(frontier)) {
      const key = `${edge.from}>${edge.to}`
      if (!seenEdges.has(key)) {
        seenEdges.add(key)
        edges.push(edge)
      }
      if (!depths.has(edge.from)) {
        depths.set(edge.from, depth)
        next.push(edge.from)
      }
    }
    frontier = next
  }
  return { depths, edges }
}

/**
 * Orders entities so every producer precedes its consumers. Ties break by
 * depth, then name. Members of a cycle are appended by depth.
 */
export function orderProducerFirst(
  nodes: ReadonlyArray<{ id: string; depth: number; name: string }>,
  edges: readonly Edge[]
): string[] {
  const ids = new Set(nodes.map((node) => node.id))
  const pending = new Map<string, Set<string>>(
    nodes.map((node) => [node.id, new Set<string>()])
  )
  for (const edge of edges)
    if (ids.has(edge.from) && ids.has(edge.to) && edge.from !== edge.to)
      pending.get(edge.from)?.add(edge.to)
  const rank = (a: (typeof nodes)[number], b: (typeof nodes)[number]) =>
    a.depth - b.depth || a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
  const remaining = [...nodes].sort(rank)
  const ordered: string[] = []
  while (remaining.length > 0) {
    const index = remaining.findIndex(
      (node) => (pending.get(node.id)?.size ?? 0) === 0
    )
    const [picked] = remaining.splice(index === -1 ? 0 : index, 1)
    if (!picked) break
    ordered.push(picked.id)
    for (const set of pending.values()) set.delete(picked.id)
  }
  return ordered
}

export type ImpactConsumer = {
  unitId: string
  unit: string
  packageName: string | null
  projectId: string
  projectName: string
  depth: number
  /** Version in the consumer's latest succeeded production Deployment. */
  productionVersion: string | null
  /** Whether that Release's bill of materials takes this package from the workspace or the registry. */
  source: 'workspace' | 'registry' | null
}

export type Impact = {
  unitId: string
  unit: string
  consumers: ImpactConsumer[]
}

type Scope = { tenantId: string; projectId: string }

async function resolveScope(
  organizationId: string,
  projectId: string
): Promise<ServiceResult<Scope>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectId)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  return { data: { tenantId: tenant.id, projectId: project.id }, error: null }
}

async function resolveImpact(
  organizationId: string,
  projectId: string,
  unitRef: string
) {
  const scope = await resolveScope(organizationId, projectId)
  if (scope.error) return scope
  const { tenantId } = scope.data
  const unit = await unitsRepository.retrieveUnit(
    tenantId,
    scope.data.projectId,
    unitRef
  )
  if (!unit)
    return {
      data: null,
      error: getError('projects/release-unit-not-found', {
        params: { unit: unitRef },
      }),
    }

  const { depths, edges } = await walkConsumers(
    unit.softwareEntityId,
    async (toIds) =>
      (await repository.listConsumerRelations(tenantId, toIds)).map((row) => ({
        from: row.fromEntityId,
        to: row.toEntityId,
      }))
  )
  const candidates = await repository.listUnitsBySoftwareEntity(tenantId, [
    ...depths.keys(),
  ])
  const readable = new Set(
    await visibleProjectIds(tenantId, [
      ...new Set(candidates.map((candidate) => candidate.projectId)),
    ])
  )
  const consumers = await Promise.all(
    candidates
      .filter(
        (candidate) =>
          candidate.id !== unit.id && readable.has(candidate.projectId)
      )
      .map(async (candidate): Promise<ImpactConsumer & { entityId: string }> => {
        const deployment = await deployments.latestSucceeded(
          tenantId,
          candidate.id,
          'production'
        )
        const bill = deployment?.release.billOfMaterials
        const entry =
          unit.packageName && Array.isArray(bill)
            ? (
                bill as Array<{ package?: unknown; source?: unknown }>
              ).find((item) => item.package === unit.packageName)
            : undefined
        return {
          entityId: candidate.softwareEntityId,
          unitId: candidate.id,
          unit: candidate.tagPrefix,
          packageName: candidate.packageName,
          projectId: candidate.projectId,
          projectName: candidate.project.name,
          depth: depths.get(candidate.softwareEntityId) ?? 0,
          productionVersion: deployment?.release.version ?? null,
          source:
            entry?.source === 'workspace' || entry?.source === 'registry'
              ? entry.source
              : null,
        }
      })
  )
  consumers.sort(
    (a, b) => a.depth - b.depth || a.unit.localeCompare(b.unit)
  )
  return { data: { tenantId, unit, consumers, edges }, error: null }
}

export async function impact(
  organizationId: string,
  projectId: string,
  unitRef: string
): Promise<ServiceResult<Impact>> {
  const result = await resolveImpact(organizationId, projectId, unitRef)
  if (result.error) return result
  const { unit, consumers } = result.data
  return {
    data: {
      unitId: unit.id,
      unit: unit.tagPrefix,
      consumers: consumers.map(({ entityId: _entityId, ...rest }) => rest),
    },
    error: null,
  }
}

export type CoordinatedGoal = {
  goalId: string
  issues: Array<{
    issueId: string
    identifier: string
    unit: string
    projectId: string
    step: number
    of: number
  }>
}

/** Opens "Coordinated change: {unit}" with one Issue per affected unit, producer first. */
export async function createCoordinatedGoal(
  organizationId: string,
  projectId: string,
  unitRef: string,
  actor: ProjectActor
): Promise<ServiceResult<CoordinatedGoal>> {
  const result = await resolveImpact(organizationId, projectId, unitRef)
  if (result.error) return result
  const { unit, consumers, edges, tenantId } = result.data

  const unitName =
    (await repository.retrieveUnitName(tenantId, unit.softwareEntityId)) ??
    unit.tagPrefix
  const members = [
    {
      id: unit.softwareEntityId,
      unitId: unit.id,
      unit: unit.tagPrefix,
      projectId: unit.projectId,
      depth: 0,
      name: unit.tagPrefix,
    },
    ...consumers.map((consumer) => ({
      id: consumer.entityId,
      unitId: consumer.unitId,
      unit: consumer.unit,
      projectId: consumer.projectId,
      depth: consumer.depth,
      name: consumer.unit,
    })),
  ]
  const order = orderProducerFirst(members, edges)
  const byEntity = new Map(members.map((member) => [member.id, member]))

  const slug = unit.tagPrefix.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  const goal = await workStructure.goalDetails.createGoal(organizationId, {
    projectId: unit.projectId,
    key: `coordinated-change-${slug.replace(/^-+|-+$/g, '')}-${Date.now().toString(36)}`,
    name: `Coordinated change: ${unitName}`,
    // The goal creator is not recorded as a follower: the follower check
    // constraint rejects the `goal` subject type (see report, Findings).
    actorUserId: null,
  })
  if (goal.error || !goal.data)
    return {
      data: null,
      error: goal.error ?? getError('projects/invalid-request'),
    }

  const created: CoordinatedGoal['issues'] = []
  const total = order.length
  for (const [index, entityId] of order.entries()) {
    const member = byEntity.get(entityId)
    if (!member) continue
    const issue = await issues.create(
      organizationId,
      {
        projectId: member.projectId,
        title: `Coordinated change: ${unitName} — ${member.unit}`,
        description: `Step ${index + 1} of ${total}`,
        // An Issue can only join a Goal of its own Project (see report, Findings).
        ...(member.projectId === unit.projectId ? { goalId: goal.data.id } : {}),
      },
      { actor: { type: actor.type, id: actor.id }, createSource: 'api' }
    )
    if (issue.error || !issue.data)
      return {
        data: null,
        error: issue.error ?? getError('projects/invalid-request'),
      }
    created.push({
      issueId: issue.data.id,
      identifier: issue.data.identifier,
      unit: member.unit,
      projectId: member.projectId,
      step: index + 1,
      of: total,
    })
  }
  return { data: { goalId: goal.data.id, issues: created }, error: null }
}
