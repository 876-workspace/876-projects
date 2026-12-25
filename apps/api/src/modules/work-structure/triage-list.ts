import type { TriageListRow } from '@876/projects/contracts'
import { triageViews } from '@876/projects/views'

import { prisma } from '../../db/index.js'
import type { PrismaWhere } from '../../platform/views/compile.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import {
  derivedCondition,
  derivedCounts,
  listCondition,
  ownColumn,
  searchColumns,
  dateColumn,
} from '../../platform/views/list-condition.js'
import { readableProjects } from '../list-views/project-scope.js'
import { requestTeams } from '../list-views/request-teams.js'
import {
  resourceListHandlers,
  type ListRequest,
} from '../list-views/resource-list.js'
import { openTriageIssues } from './team-triage.repository.js'

/** Teams the caller may read that sort new issues before they start. */
async function triageTeams(request: ListRequest) {
  const readable = await requestTeams(request)
  return prisma.team.findMany({
    where: {
      tenantId: request.tenantId,
      id: { in: [...readable.keys()] },
      triageEnabled: true,
      status: 'active',
    },
    orderBy: { name: 'asc' },
    select: { id: true, name: true },
  })
}

const triageColumn = (match: Record<string, unknown>): PrismaWhere => ({
  triage: { is: match },
})

const SOURCES = Object.fromEntries(
  triageViews.fieldsById.source!.options!.map(({ value }) => [
    value,
    triageColumn({ source: value }),
  ])
)

export const triageList = resourceListHandlers<object, TriageListRow>({
  resource: triageViews,
  model: () => prisma.issue,
  async where(request, { q }) {
    const teams = await triageTeams(request)
    const readable = readableProjects(request)
    return {
      data: {
        AND: [
          openTriageIssues(
            request.tenantId,
            teams.map(({ id }) => id),
            toDbUnixSeconds(nowUnixSeconds())
          ),
          readable
            ? { OR: [{ projectId: null }, { projectId: { in: readable } }] }
            : {},
          searchColumns(q, 'title', 'identifier', 'summary'),
        ],
      },
      error: null,
    }
  },
  fieldMap: () => ({
    title: { path: 'title', type: 'text' },
    team: listCondition(ownColumn, 'teamId', true),
    source: derivedCondition(SOURCES),
    priority: { path: 'priority' },
    project: listCondition(ownColumn, 'projectId', true),
    creator: listCondition(ownColumn, 'creatorUserId', true),
    enteredAt: dateColumn('triage.enteredAt'),
  }),
  sortMap: {
    enteredAt: (direction) => [{ triage: { enteredAt: direction } }],
  },
  groups: {
    team: 'teamId',
    source: derivedCounts(SOURCES, (where) => prisma.issue.count({ where })),
    priority: 'priority',
  },
  options: async (request) => ({
    team: (await triageTeams(request)).map(({ id, name }) => ({
      value: id,
      label: name,
    })),
  }),
  async items({ tenantId }, ids) {
    const rows = await prisma.issue.findMany({
      where: { tenantId, id: { in: ids } },
      select: {
        id: true,
        identifier: true,
        title: true,
        priority: true,
        creatorUserId: true,
        project: { select: { name: true } },
        team: { select: { id: true, key: true, name: true } },
        triage: { select: { source: true, enteredAt: true } },
      },
    })
    return rows.flatMap(({ team, triage, project, creatorUserId, ...issue }) =>
      team && triage
        ? [
            {
              ...issue,
              priority: issue.priority as TriageListRow['priority'],
              team,
              source: triage.source,
              projectName: project?.name ?? null,
              createdBy: creatorUserId,
              enteredAt: Number(triage.enteredAt),
            },
          ]
        : []
    )
  },
})
