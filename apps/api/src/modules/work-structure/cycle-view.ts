import type { CycleListRow } from '@876/projects/contracts'
import { cycleViews, CYCLE_STATUSES } from '@876/projects/views'

import { prisma } from '../../db/index.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import type { PrismaWhere } from '../../platform/views/compile.js'
import {
  dateColumn,
  derivedCondition,
  listCondition,
  ownColumn,
  searchColumns,
} from '../../platform/views/list-condition.js'
import { requestTeams, teamOptions } from '../list-views/request-teams.js'
import {
  resourceListHandlers,
  scopeIdSchema,
} from '../list-views/resource-list.js'
import {
  canReadSharedScope,
  getRequestProjectAccessScope,
  readableTeamIdsFor,
  resolveProjectActor,
} from '../software/project-access.js'
import {
  deriveCycleProgress,
  serializeCycle,
  type CycleRow,
} from './cycles.serializers.js'

/** The query twin of `deriveCycleStatus`. */
function cycleStatusConditions(
  now = toDbUnixSeconds(nowUnixSeconds())
): Record<(typeof CYCLE_STATUSES)[number], PrismaWhere> {
  return {
    upcoming: { completedAt: null, startsAt: { gt: now } },
    active: { completedAt: null, startsAt: { lte: now }, endsAt: { gte: now } },
    completed: {
      OR: [
        { completedAt: { not: null } },
        { startsAt: { lte: now }, endsAt: { lt: now } },
      ],
    },
  }
}

/** Cycles of the organization, or of one Project or Team. */
export const cycleList = resourceListHandlers<
  { project?: string; team?: string },
  CycleListRow
>({
  resource: cycleViews,
  scope: { project: scopeIdSchema, team: scopeIdSchema },
  model: () => prisma.cycle,
  async where({ tenantId, req, res }, { project, team, q }) {
    const access = getRequestProjectAccessScope(res)
    let readable: PrismaWhere = {}
    if (access && !access.unrestricted) {
      const actor = await resolveProjectActor(req, res)
      const shared = canReadSharedScope(actor)
      const teams = shared ? await readableTeamIdsFor(actor) : undefined
      readable = {
        OR: [
          { projectId: { in: [...access.readableIds] } },
          // A cycle of no Project belongs to the organization or to a Team.
          ...(shared
            ? [
                {
                  projectId: null,
                  ...(teams
                    ? { OR: [{ teamId: null }, { teamId: { in: teams } }] }
                    : {}),
                },
              ]
            : []),
        ],
      }
    }
    return {
      data: {
        AND: [
          { tenantId, deletedAt: null },
          readable,
          project ? { projectId: project } : {},
          team ? { teamId: team } : {},
          searchColumns(q, 'name', 'focus'),
        ],
      },
      error: null,
    }
  },
  fieldMap: () => ({
    name: { path: 'name', type: 'text' },
    status: derivedCondition(cycleStatusConditions()),
    project: listCondition(ownColumn, 'projectId', true),
    team: listCondition(ownColumn, 'teamId', true),
    startsAt: dateColumn('startsAt'),
    endsAt: dateColumn('endsAt'),
  }),
  sortMap: { startsAt: 'startsAt', endsAt: 'endsAt', name: 'name' },
  groups: {
    project: 'projectId',
    team: 'teamId',
    status: (where) => {
      const conditions = cycleStatusConditions()
      return Promise.all(
        CYCLE_STATUSES.map(async (value) => ({
          value,
          count: await prisma.cycle.count({
            where: { AND: [where, conditions[value]] },
          }),
        }))
      )
    },
  },
  options: async (request) => ({ team: await teamOptions(request) }),
  async items(request, ids) {
    const { tenantId } = request
    const [rows, teams] = await Promise.all([
      prisma.cycle.findMany({
        where: { tenantId, id: { in: ids } },
        include: { project: { select: { name: true } } },
      }),
      requestTeams(request),
    ])
    const metrics = await cycleMetrics(tenantId, rows)
    return rows.map((row) => ({
      ...metrics(row),
      projectName: row.project?.name ?? null,
      teamName: row.teamId ? (teams.get(row.teamId) ?? null) : null,
    }))
  },
})

/** Every cycle's numbers in two queries, however many cycles there are. */
async function cycleMetrics(tenantId: string, cycles: readonly CycleRow[]) {
  const ids = cycles.map((cycle) => cycle.id)
  const [issues, changes] = await Promise.all([
    prisma.issue.findMany({
      where: { tenantId, cycleId: { in: ids }, deletedAt: null },
      select: {
        cycleId: true,
        estimate: true,
        completedAt: true,
        workflowState: { select: { category: true } },
      },
    }),
    prisma.issueEvent.findMany({
      where: {
        tenantId,
        type: 'cycle-changed',
        OR: [{ fromValue: { in: ids } }, { toValue: { in: ids } }],
        createdAt: {
          gte: least(cycles.map((cycle) => BigInt(cycle.startsAt))),
          lt: -least(cycles.map((cycle) => -BigInt(cycle.endsAt))),
        },
      },
      select: { fromValue: true, toValue: true, createdAt: true },
    }),
  ])
  return (cycle: CycleRow) => {
    const start = BigInt(cycle.startsAt)
    const end = BigInt(cycle.endsAt)
    const own = issues.filter((issue) => issue.cycleId === cycle.id)
    const during = changes.filter(
      ({ createdAt }) => createdAt >= start && createdAt < end
    )
    return serializeCycle(
      cycle,
      deriveCycleProgress(cycle.id, own, during),
      own.filter(
        ({ completedAt }) =>
          completedAt !== null && completedAt >= start && completedAt <= end
      ).length
    )
  }
}

const least = (values: readonly bigint[]) =>
  values.reduce((low, value) => (value < low ? value : low))
