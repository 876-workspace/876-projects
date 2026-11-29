import type { SystemMap } from '@876/projects/contracts'
import { systemMapSchema } from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import * as tenants from '../tenants/index.js'
import { hiddenProjectIds, type KnowledgeActor } from './knowledge.actor.js'
import * as repository from './software.repository.js'

export const SYSTEM_MAP_MAX_APPLICATIONS = 200
export const SYSTEM_MAP_MAX_PARTS = 50
export const SYSTEM_MAP_MAX_RELATIONS = 2000
const MAX_DEPTH = 6

type Part = SystemMap['applications'][number]['parts'][number]
const PART_KINDS = new Set<string>(['service', 'package', 'worker'])

function purposeOf(
  pages: readonly {
    unitStatus: string | null
    fields: Record<string, unknown>
  }[]
): string | null {
  for (const page of pages) {
    if (page.unitStatus === 'stub' || page.unitStatus === 'stale') continue
    const purpose = page.fields.purpose
    if (typeof purpose === 'string' && purpose.trim()) return purpose.trim()
  }
  return null
}

function participantKeys(fields: Record<string, unknown>): string[] {
  const participants = fields.participants
  if (!Array.isArray(participants)) return []
  return participants.flatMap((participant) =>
    participant &&
    typeof participant === 'object' &&
    typeof (participant as { entityKey?: unknown }).entityKey === 'string'
      ? [(participant as { entityKey: string }).entityKey]
      : []
  )
}

/**
 * Every Application the caller may read, with its Services, Packages and
 * Workers, the relations between them and the workflows that cross
 * Applications. `readableProjectIds` is the caller's Project access decision
 * (null when Team access is not enforced); entities of other Projects are
 * never loaded, and a relation into one carries a null target.
 */
export async function systemMap(
  organizationId: string,
  readableProjectIds: ReadonlySet<string> | null,
  actor?: KnowledgeActor
) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const hidden = actor ? await hiddenProjectIds(tenant.id, actor) : []
  const projects = await repository.listSystemMapProjects(
    tenant.id,
    readableProjectIds,
    hidden
  )
  const projectById = new Map(projects.map((project) => [project.id, project]))
  const projectIds = [...projectById.keys()]
  let truncated = false

  const applicationRows =
    projectIds.length === 0
      ? []
      : await repository.listSystemMapApplications(
          tenant.id,
          projectIds,
          SYSTEM_MAP_MAX_APPLICATIONS
        )
  if (applicationRows.length > SYSTEM_MAP_MAX_APPLICATIONS) truncated = true
  const applications = applicationRows.slice(0, SYSTEM_MAP_MAX_APPLICATIONS)

  // Walk the tree below each Application, remembering which Application owns
  // every entity so workflow participants resolve to one.
  const applicationOf = new Map<string, string>()
  const byKey = new Map<string, string>()
  const parts = new Map<string, Part[]>()
  const entityProject = new Map<string, string>()
  for (const application of applications) {
    applicationOf.set(application.id, application.id)
    byKey.set(`${application.projectId}:${application.key}`, application.id)
    entityProject.set(application.id, application.projectId)
    parts.set(application.id, [])
  }
  let frontier = applications.map((application) => application.id)
  for (let depth = 0; depth < MAX_DEPTH && frontier.length > 0; depth++) {
    const children = await repository.listSystemMapChildren(
      tenant.id,
      projectIds,
      frontier
    )
    if (children.length >= repository.SYSTEM_MAP_ENTITY_LIMIT) truncated = true
    frontier = []
    for (const child of children) {
      const owner = applicationOf.get(child.parentEntityId ?? '')
      if (!owner || applicationOf.has(child.id)) continue
      applicationOf.set(child.id, owner)
      byKey.set(`${child.projectId}:${child.key}`, owner)
      entityProject.set(child.id, child.projectId)
      frontier.push(child.id)
      if (!PART_KINDS.has(child.kind)) continue
      const list = parts.get(owner)!
      if (list.length >= SYSTEM_MAP_MAX_PARTS) {
        truncated = true
        continue
      }
      list.push({
        entityId: child.id,
        kind: child.kind as Part['kind'],
        key: child.key,
        name: child.name,
        summary: child.summary,
      })
    }
  }
  const shownIds = new Set<string>(applications.map((a) => a.id))
  for (const list of parts.values())
    for (const part of list) shownIds.add(part.entityId)

  const overviewPages = applications.length
    ? await repository.listSystemMapUnitPages(
        tenant.id,
        'overview',
        applications.map((application) => application.id)
      )
    : []

  const relationRows = shownIds.size
    ? await repository.listSystemMapRelations(
        tenant.id,
        [...shownIds],
        SYSTEM_MAP_MAX_RELATIONS
      )
    : []
  if (relationRows.length > SYSTEM_MAP_MAX_RELATIONS) truncated = true
  const relations: SystemMap['relations'] = []
  for (const relation of relationRows.slice(0, SYSTEM_MAP_MAX_RELATIONS)) {
    const target = relation.toEntity
    if (target.archivedAt !== null) continue
    const fromProject = entityProject.get(relation.fromEntityId)
    if (!projectById.has(target.projectId)) {
      relations.push({
        fromEntityId: relation.fromEntityId,
        toEntityId: null,
        type: relation.type as SystemMap['relations'][number]['type'],
        crossProject: true,
      })
      continue
    }
    if (!shownIds.has(target.id)) continue
    relations.push({
      fromEntityId: relation.fromEntityId,
      toEntityId: target.id,
      type: relation.type as SystemMap['relations'][number]['type'],
      crossProject: fromProject !== target.projectId,
    })
  }

  const workflowEntities = projectIds.length
    ? await repository.listSystemMapWorkflowEntities(tenant.id, projectIds)
    : []
  const workflowPages = workflowEntities.length
    ? await repository.listSystemMapUnitPages(
        tenant.id,
        'workflow',
        workflowEntities.map((entity) => entity.id)
      )
    : []
  const applicationName = new Map(
    applications.map((application) => [application.id, application.name])
  )
  const endToEndWorkflows: SystemMap['endToEndWorkflows'] = []
  for (const entity of workflowEntities) {
    const owners = new Set<string>()
    for (const page of workflowPages.filter((p) => p.entityId === entity.id))
      for (const key of participantKeys(page.fields)) {
        const owner = byKey.get(`${entity.projectId}:${key}`)
        if (owner) owners.add(owner)
      }
    if (owners.size < 2) continue
    endToEndWorkflows.push({
      entityId: entity.id,
      projectKey: projectById.get(entity.projectId)!.key,
      name: entity.name,
      applications: [...owners].map((id) => applicationName.get(id)!),
    })
  }

  return {
    data: systemMapSchema.parse({
      object: 'projects.system-map',
      applications: applications.map((application) => {
        const project = projectById.get(application.projectId)!
        return {
          entityId: application.id,
          projectId: project.id,
          projectKey: project.key,
          projectName: project.name,
          key: application.key,
          name: application.name,
          purpose: purposeOf(
            overviewPages.filter((page) => page.entityId === application.id)
          ),
          docDepth: application.docDepth,
          parts: parts.get(application.id) ?? [],
        }
      }),
      relations,
      endToEndWorkflows,
      truncated,
    }),
    error: null,
  }
}
