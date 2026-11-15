import type { SystemMap } from '@876/projects/contracts'
import { flowDiagramSchema } from '@876/projects/exhibits'

type MapApplication = SystemMap['applications'][number]

export type SystemMapProjectGroup = {
  projectId: string
  projectKey: string
  projectName: string
  applications: MapApplication[]
}

/** Applications grouped by Project, in the order the API listed them. */
export function groupByProject(
  applications: readonly MapApplication[]
): SystemMapProjectGroup[] {
  const groups = new Map<string, SystemMapProjectGroup>()
  for (const application of applications) {
    const group = groups.get(application.projectId) ?? {
      projectId: application.projectId,
      projectKey: application.projectKey,
      projectName: application.projectName,
      applications: [],
    }
    group.applications.push(application)
    groups.set(application.projectId, group)
  }
  return [...groups.values()]
}

/** Names for every entity the map shows, so a relation row can name its ends. */
export function entityNames(
  applications: readonly MapApplication[]
): Map<string, string> {
  const names = new Map<string, string>()
  for (const application of applications) {
    names.set(application.entityId, application.name)
    for (const part of application.parts) names.set(part.entityId, part.name)
  }
  return names
}

/**
 * A `diagram.flow` payload of Applications and the relations between them, or
 * null when there is nothing to draw or the exhibit contract would reject it.
 */
export function systemMapDiagram(map: SystemMap): unknown | null {
  const applicationOf = new Map<string, string>()
  for (const application of map.applications) {
    applicationOf.set(application.entityId, application.entityId)
    for (const part of application.parts)
      applicationOf.set(part.entityId, application.entityId)
  }
  const seen = new Set<string>()
  const edges: { from: string; to: string; label: string }[] = []
  for (const relation of map.relations) {
    const from = applicationOf.get(relation.fromEntityId)
    const to = relation.toEntityId
      ? applicationOf.get(relation.toEntityId)
      : undefined
    if (!from || !to || from === to) continue
    const key = `${from}|${to}|${relation.type}`
    if (seen.has(key)) continue
    seen.add(key)
    edges.push({ from, to, label: relation.type })
  }
  if (edges.length === 0) return null
  const parsed = flowDiagramSchema.safeParse({
    nodes: map.applications.map((application) => ({
      id: application.entityId,
      label: application.name,
    })),
    edges,
    direction: 'horizontal',
  })
  return parsed.success
    ? { exhibit: 'diagram.flow', version: 1, data: parsed.data }
    : null
}
