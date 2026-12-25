import type { GoalListRow } from '@876/projects/contracts'
import { goalViews } from '@876/projects/views'

import { prisma } from '../../db/index.js'
import { getError } from '../../http/errors.js'
import {
  dateColumn,
  listCondition,
  ownColumn,
  searchColumns,
} from '../../platform/views/list-condition.js'
import { requestTeams, teamOptions } from '../list-views/request-teams.js'
import {
  resourceListHandlers,
  scopeIdSchema,
} from '../list-views/resource-list.js'
import { resolveProject } from '../projects/index.js'
import { getRequestProjectAccessScope } from '../software/project-access.js'
import { workProgressBy } from './work-progress.js'
import { serializeGoal } from './work-structure.serializers.js'

type GoalScope = { project?: string; team?: string }

/** Goals of the organization, or of one Project or Team. */
export const goalList = resourceListHandlers<GoalScope, GoalListRow>({
  resource: goalViews,
  scope: { project: scopeIdSchema, team: scopeIdSchema },
  model: () => prisma.goal,
  async where({ tenantId, res }, { project, team, q }) {
    const access = getRequestProjectAccessScope(res)
    const readable =
      access && !access.unrestricted ? access.readableIds : undefined
    const scoped = project ? await resolveProject(tenantId, project) : null
    if (project && (!scoped || (readable && !readable.has(scoped.id))))
      return { data: null, error: getError('projects/project-not-found') }
    return {
      data: {
        AND: [
          { tenantId, deletedAt: null },
          readable ? { projectId: { in: [...readable] } } : {},
          scoped ? { projectId: scoped.id } : {},
          team ? { teamId: team } : {},
          searchColumns(q, 'name', 'key', 'summary'),
        ],
      },
      error: null,
    }
  },
  fieldMap: () => ({
    name: { path: 'name', type: 'text' },
    status: { path: 'status' },
    project: listCondition(ownColumn, 'projectId', false),
    team: listCondition(ownColumn, 'teamId', true),
    owner: listCondition(ownColumn, 'ownerUserId', true),
    targetDate: dateColumn('targetDate', true),
    createdAt: dateColumn('createdAt'),
  }),
  sortMap: { createdAt: 'createdAt', name: 'name', targetDate: 'targetDate' },
  groups: {
    status: 'status',
    project: 'projectId',
    team: 'teamId',
    owner: 'ownerUserId',
  },
  options: async (request) => ({ team: await teamOptions(request) }),
  async items(request, ids) {
    const { tenantId } = request
    const [rows, progress, teams] = await Promise.all([
      prisma.goal.findMany({
        where: { tenantId, id: { in: ids } },
        include: { project: { select: { name: true } } },
      }),
      workProgressBy(tenantId, 'goalId', ids),
      requestTeams(request),
    ])
    return rows.map((row) => ({
      ...(serializeGoal(row) as GoalListRow),
      projectName: row.project.name,
      teamName: row.teamId ? (teams.get(row.teamId) ?? null) : null,
      progress: progress(row.id),
    }))
  },
})
