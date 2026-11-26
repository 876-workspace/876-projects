import {
  INITIATIVE_MAX_DEPTH,
  INITIATIVE_ROLLUP_SCHEMA_VERSION,
  type InitiativeRollup,
} from '@876/projects/contracts'

import { prisma } from '../../db/index.js'
import { getError } from '../../http/errors.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { getProjectProgressMany } from '../projects/project-progress.service.js'
import type { AccessibleProjectScope } from '../software/project-access.js'
import { visibleProjectIds } from './initiative-visibility.js'
import {
  resolveInitiative,
  tenantFor,
  type ServiceResult,
} from './initiatives.service.js'

/** Weeks of completed Issues behind `completionRatePerWeek`. */
export const COMPLETION_WINDOW_WEEKS = 4

type TreeRow = { root_id: string; id: string }
type LinkRow = { initiative_id: string; project_id: string; status: string }

/**
 * Rolls up many Initiatives at once. Every number is derived; nothing is
 * stored. The query count is fixed regardless of how many Initiatives,
 * Projects or Issues exist: one tree walk, one link read, one visibility
 * pass, one `getProjectProgressMany`, one health read, one completion read.
 * Projects are deduplicated across parent and child, archived Projects and
 * archived child Initiatives are excluded, and canceled Projects are counted
 * separately and never enter the percentage.
 */
export async function getInitiativeRollups(
  tenantId: string,
  rootIds: readonly string[],
  scope?: AccessibleProjectScope | null
): Promise<Map<string, InitiativeRollup>> {
  const result = new Map<string, InitiativeRollup>()
  const roots = [...new Set(rootIds)]
  if (roots.length === 0) return result
  const generatedAt = nowUnixSeconds()

  const tree = await prisma.$queryRaw<TreeRow[]>`
    WITH RECURSIVE tree AS (
      SELECT id AS root_id, id, 1 AS depth
      FROM projects_initiatives
      WHERE tenant_id = ${tenantId} AND id = ANY(${roots}::text[])
      UNION ALL
      SELECT tree.root_id, c.id, tree.depth + 1
      FROM projects_initiatives c
      JOIN tree ON c.parent_initiative_id = tree.id
      WHERE c.tenant_id = ${tenantId}
        AND c.archived_at IS NULL
        AND tree.depth < ${INITIATIVE_MAX_DEPTH}
    )
    SELECT root_id, id FROM tree`
  if (tree.length === 0) return result
  const treeIds = [...new Set(tree.map((row) => row.id))]

  const links = await prisma.$queryRaw<LinkRow[]>`
    SELECT ip.initiative_id, p.id AS project_id, p.status
    FROM projects_initiative_projects ip
    JOIN projects_projects p
      ON p.tenant_id = ip.tenant_id AND p.id = ip.project_id
    WHERE ip.tenant_id = ${tenantId}
      AND ip.initiative_id = ANY(${treeIds}::text[])
      AND p.archived_at IS NULL`

  const statusOf = new Map(links.map((row) => [row.project_id, row.status]))
  const allowed = new Set(
    await visibleProjectIds(tenantId, [...statusOf.keys()], scope)
  )
  const projectIds = [...allowed]
  const activeIds = projectIds.filter((id) => statusOf.get(id) === 'active')
  const liveIds = projectIds.filter((id) => statusOf.get(id) !== 'canceled')
  const since = toDbUnixSeconds(
    generatedAt - COMPLETION_WINDOW_WEEKS * 7 * 86_400
  )

  const [progress, health, completed] = await Promise.all([
    getProjectProgressMany(tenantId, projectIds),
    // Dynamic import: coordination depends on this module.
    import('../coordination/index.js').then((coordination) =>
      coordination.latestPublishedHealthMany(tenantId, 'project', activeIds)
    ),
    liveIds.length === 0
      ? Promise.resolve([])
      : prisma.issue.groupBy({
          by: ['projectId'],
          where: {
            tenantId,
            projectId: { in: liveIds },
            deletedAt: null,
            completedAt: { gte: since },
          },
          _count: { _all: true },
        }),
  ])
  const completedBy = new Map(
    completed.map((row) => [row.projectId, row._count._all])
  )

  const initiativesOfRoot = new Map<string, Set<string>>()
  for (const row of tree) {
    const set = initiativesOfRoot.get(row.root_id) ?? new Set<string>()
    set.add(row.id)
    initiativesOfRoot.set(row.root_id, set)
  }
  const projectsOfInitiative = new Map<string, string[]>()
  for (const row of links) {
    if (!allowed.has(row.project_id)) continue
    const list = projectsOfInitiative.get(row.initiative_id) ?? []
    list.push(row.project_id)
    projectsOfInitiative.set(row.initiative_id, list)
  }

  for (const [rootId, members] of initiativesOfRoot) {
    const ids = new Set<string>()
    for (const initiativeId of members)
      for (const projectId of projectsOfInitiative.get(initiativeId) ?? [])
        ids.add(projectId)

    let measurable = 0
    let unknown = 0
    let canceled = 0
    let finished = 0
    let ratioSum = 0
    const onProjectHealth = { onTrack: 0, atRisk: 0, offTrack: 0, noUpdate: 0 }
    const rates: InitiativeRollup['completionRatePerWeek'] = []

    for (const projectId of [...ids].sort()) {
      const status = statusOf.get(projectId)
      if (status === 'completed') finished++
      if (status === 'canceled') {
        canceled++
        continue
      }
      const work = progress.get(projectId)?.work
      if (work && work.total > 0) {
        measurable++
        ratioSum += work.completed / work.total
      } else unknown++
      if (status === 'active') {
        const value = health.get(projectId)
        if (value === 'on-track') onProjectHealth.onTrack++
        else if (value === 'at-risk') onProjectHealth.atRisk++
        else if (value === 'off-track') onProjectHealth.offTrack++
        else onProjectHealth.noUpdate++
      }
      rates.push({
        projectId,
        issuesPerWeek:
          Math.round(
            ((completedBy.get(projectId) ?? 0) / COMPLETION_WINDOW_WEEKS) * 100
          ) / 100,
        windowWeeks: COMPLETION_WINDOW_WEEKS,
      })
    }

    result.set(rootId, {
      object: 'projects.initiative-rollup',
      schemaVersion: INITIATIVE_ROLLUP_SCHEMA_VERSION,
      initiativeId: rootId,
      generatedAt,
      initiativeCount: members.size,
      percentage:
        // Projects weigh equally, so one large Project cannot hide the others.
        measurable > 0 ? Math.round((ratioSum / measurable) * 10_000) / 100 : null,
      measurableProjects: measurable,
      completedProjects: finished,
      canceledProjects: canceled,
      unknownProgressProjects: unknown,
      totalProjects: ids.size,
      activeProjectsHealth: onProjectHealth,
      completionRatePerWeek: rates,
    })
  }
  return result
}

/**
 * One Initiative's rollup for a tenant-verified Initiative id, or `null`.
 * Used by coordination to snapshot a published Update.
 */
export async function getInitiativeRollup(
  tenantId: string,
  initiativeId: string,
  scope?: AccessibleProjectScope | null
): Promise<InitiativeRollup | null> {
  return (
    (await getInitiativeRollups(tenantId, [initiativeId], scope)).get(
      initiativeId
    ) ?? null
  )
}

export async function retrieveRollup(
  organizationId: string,
  ref: string,
  scope?: AccessibleProjectScope | null
): Promise<ServiceResult<InitiativeRollup>> {
  const tenant = await tenantFor(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const row = await resolveInitiative(tenant.tenantId, ref)
  if (!row)
    return { data: null, error: getError('projects/initiative-not-found') }
  const rollup = await getInitiativeRollup(tenant.tenantId, row.id, scope)
  return rollup
    ? { data: rollup, error: null }
    : { data: null, error: getError('projects/initiative-not-found') }
}

/** List-level rollups for up to 50 Initiatives, with no per-row queries. */
export async function listRollups(
  organizationId: string,
  refs: string[],
  scope?: AccessibleProjectScope | null
): Promise<ServiceResult<InitiativeRollup[]>> {
  const tenant = await tenantFor(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const ids = refs.filter((ref) => ref.startsWith('ini_'))
  const rollups = await getInitiativeRollups(tenant.tenantId, ids, scope)
  return {
    data: ids.flatMap((id) => {
      const rollup = rollups.get(id)
      return rollup ? [rollup] : []
    }),
    error: null,
  }
}
