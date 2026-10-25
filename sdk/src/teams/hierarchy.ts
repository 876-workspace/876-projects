export type TeamHierarchyNode = {
  id: string
  tenantId: string
  parentTeamId: string | null
  status: 'active' | 'retired'
  accessMode: 'open' | 'closed' | 'private'
  visibilityUnderPrivateParent?:
    | 'restricted_to_parent_members'
    | 'fully_private'
    | null
}

export type TeamHierarchyChange = {
  teamId: string
  fromParentTeamId: string | null
  toParentTeamId: string | null
  affectedTeamIds: string[]
  currentDepth: number
  resultingDepth: number
}

export type TeamHierarchyPlan =
  | { ok: false; reason: 'team-not-found' | 'parent-not-found' | 'same-team' | 'cycle' | 'retired' | 'cross-tenant' | 'private-parent-policy' | 'depth-exceeded' | 'missing-depth-entitlement' }
  | { ok: true; change: TeamHierarchyChange }

/** Pure dry-run planner shared by API previews, mutation validation and tests. */
export function planTeamHierarchyChange(params: {
  teams: readonly TeamHierarchyNode[]
  teamId: string
  parentTeamId: string | null
  maxDepth: number | null | undefined
}): TeamHierarchyPlan {
  const byId = new Map(params.teams.map((team) => [team.id, team]))
  const team = byId.get(params.teamId)
  if (!team) return { ok: false, reason: 'team-not-found' }
  if (team.status !== 'active') return { ok: false, reason: 'retired' }
  if (params.maxDepth === undefined)
    return { ok: false, reason: 'missing-depth-entitlement' }

  const parent = params.parentTeamId ? byId.get(params.parentTeamId) : null
  if (params.parentTeamId && !parent)
    return { ok: false, reason: 'parent-not-found' }
  if (parent?.id === team.id) return { ok: false, reason: 'same-team' }
  if (parent && parent.tenantId !== team.tenantId)
    return { ok: false, reason: 'cross-tenant' }
  if (parent && parent.status !== 'active') return { ok: false, reason: 'retired' }
  if (
    parent?.accessMode === 'private' &&
    team.visibilityUnderPrivateParent !== 'restricted_to_parent_members' &&
    team.visibilityUnderPrivateParent !== 'fully_private'
  )
    return { ok: false, reason: 'private-parent-policy' }

  const children = new Map<string, string[]>()
  for (const candidate of params.teams) {
    if (candidate.parentTeamId) {
      const list = children.get(candidate.parentTeamId) ?? []
      list.push(candidate.id)
      children.set(candidate.parentTeamId, list)
    }
  }
  const affectedTeamIds: string[] = []
  const visited = new Set<string>()
  const collect = (id: string): boolean => {
    if (visited.has(id)) return false
    visited.add(id)
    affectedTeamIds.push(id)
    for (const childId of children.get(id) ?? [])
      if (!collect(childId)) return false
    return true
  }
  if (!collect(team.id)) return { ok: false, reason: 'cycle' }

  let currentDepth = 1
  let cursor = team.parentTeamId
  const oldPath = new Set([team.id])
  while (cursor) {
    if (oldPath.has(cursor)) return { ok: false, reason: 'cycle' }
    oldPath.add(cursor)
    const ancestor = byId.get(cursor)
    if (!ancestor) return { ok: false, reason: 'parent-not-found' }
    currentDepth += 1
    cursor = ancestor.parentTeamId
  }

  let parentDepth = 0
  cursor = params.parentTeamId
  const newPath = new Set<string>()
  while (cursor) {
    if (cursor === team.id || newPath.has(cursor))
      return { ok: false, reason: 'cycle' }
    newPath.add(cursor)
    const ancestor = byId.get(cursor)
    if (!ancestor) return { ok: false, reason: 'parent-not-found' }
    parentDepth += 1
    cursor = ancestor.parentTeamId
  }
  const subtreeHeight = (id: string): number =>
    1 + Math.max(0, ...(children.get(id) ?? []).map(subtreeHeight))
  currentDepth += subtreeHeight(team.id) - 1
  const resultingDepth = parentDepth + subtreeHeight(team.id)
  if (params.maxDepth !== null && resultingDepth > params.maxDepth)
    return { ok: false, reason: 'depth-exceeded' }

  return {
    ok: true,
    change: {
      teamId: team.id,
      fromParentTeamId: team.parentTeamId,
      toParentTeamId: params.parentTeamId,
      affectedTeamIds,
      currentDepth,
      resultingDepth,
    },
  }
}
