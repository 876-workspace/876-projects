import type { ProjectListRow } from '@876/projects/contracts'

import { prisma } from '../../db/index.js'
import { fromDbUnixSeconds } from '../../platform/timestamps.js'
import { openBlockedProjectIssuesWhere } from '../issues/issue-filter-query.js'
import { getProjectProgressMany } from './project-progress.service.js'
import { serializeProject } from './projects.serializers.js'
import { cadenceStatesFor } from './projects.service.js'

/**
 * Projects with their Teams, progress, blocked work and last update. The same
 * few queries run however many Projects there are.
 */
export async function projectListRows(
  tenantId: string,
  ids: string[]
): Promise<ProjectListRow[]> {
  const [rows, projectTeams, updates, blocked, progress] = await Promise.all([
    prisma.project.findMany({
      where: { tenantId, id: { in: ids } },
      include: { _count: { select: { members: true } } },
    }),
    prisma.projectTeam.findMany({
      where: {
        tenantId,
        projectId: { in: ids },
        team: { is: { accessMode: 'open' } },
      },
      select: {
        projectId: true,
        team: { select: { id: true, key: true, name: true } },
      },
      // The leading Team first.
      orderBy: [{ role: 'desc' }, { createdAt: 'asc' }, { id: 'asc' }],
    }),
    prisma.statusUpdate.groupBy({
      by: ['subjectId'],
      where: {
        tenantId,
        subjectType: 'project',
        subjectId: { in: ids },
        deletedAt: null,
        publishedAt: { not: null },
      },
      _max: { publishedAt: true },
    }),
    prisma.issue.groupBy({
      by: ['projectId'],
      where: {
        ...openBlockedProjectIssuesWhere(tenantId, ''),
        projectId: { in: ids },
      },
      _count: { _all: true },
    }),
    getProjectProgressMany(tenantId, ids),
  ])
  const cadence = await cadenceStatesFor(tenantId, rows)

  const updatedAt = new Map(
    updates.map((row) => [row.subjectId, row._max.publishedAt])
  )
  const blockedCount = new Map(
    blocked.map((row) => [row.projectId, row._count._all])
  )
  return rows.flatMap((row) => {
    const ownProgress = progress.get(row.id)
    if (!ownProgress) return []
    const last = updatedAt.get(row.id)
    return [
      {
        ...(serializeProject(
          row,
          undefined,
          [],
          cadence.get(row.id)
        ) as ProjectListRow),
        teams: projectTeams.flatMap(({ projectId, team }) =>
          projectId === row.id ? [team] : []
        ),
        progress: ownProgress,
        blockedIssueCount: blockedCount.get(row.id) ?? 0,
        lastUpdateAt: last ? fromDbUnixSeconds(last) : null,
      },
    ]
  })
}
