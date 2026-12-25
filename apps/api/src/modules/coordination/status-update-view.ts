import type { UpdateListRow } from '@876/projects/contracts'
import { updateViews } from '@876/projects/views'

import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { getError } from '../../http/errors.js'
import {
  fromDbUnixSeconds,
  nullableFromDbUnixSeconds,
} from '../../platform/timestamps.js'
import type {
  PrismaWhere,
  ViewFieldBuilder,
} from '../../platform/views/compile.js'
import {
  dateColumn,
  derivedCondition,
  listCondition,
  ownColumn,
} from '../../platform/views/list-condition.js'
import { filterConditions } from '../../platform/views/resolve-list-query.js'
import { requestTeams, teamOptions } from '../list-views/request-teams.js'
import {
  resourceListHandlers,
  type ListRequest,
} from '../list-views/resource-list.js'
import { resolveProjectActor } from '../software/project-access.js'
import { canEditProjects } from './coordination.viewer.js'
import { visibleFeedSubjects } from './status-update-feed.repository.js'
import { feedVisibility } from './status-update-feed.service.js'

type Subject = {
  id: string
  kind: 'project' | 'initiative'
  name: string
  follow: boolean
  directlyFollowed: boolean
}
type Access = { subjects: Subject[] }

const known = new WeakMap<ListRequest['res'], Promise<Access | null>>()

/** The Projects and Initiatives whose updates the caller may read. */
function readable({ req, res, tenantId }: ListRequest) {
  const reading =
    known.get(res) ??
    resolveProjectActor(req, res).then(async (actor) => {
      const scope = await feedVisibility({ tenantId, actor })
      if (!scope) return null
      const subjects = await prisma.$queryRaw<Subject[]>(Prisma.sql`
        ${visibleFeedSubjects(scope)}
        SELECT id, kind, name, follow, "directlyFollowed" FROM subjects
      `)
      return { subjects }
    })
  known.set(res, reading)
  return reading
}

const about = (subjects: readonly Pick<Subject, 'id' | 'kind'>[]) => ({
  OR: (['project', 'initiative'] as const).map((kind) => ({
    subjectType: kind,
    subjectId: {
      in: subjects.flatMap((subject) =>
        subject.kind === kind ? [subject.id] : []
      ),
    },
  })),
})

const STATUSES = {
  published: { publishedAt: { not: null } },
  draft: { publishedAt: null },
}

/** Matches updates of the subjects a relation leads to. */
const throughSubjects =
  (
    links: readonly { id: string; subject: Pick<Subject, 'id' | 'kind'> }[]
  ): ViewFieldBuilder =>
  ({ operator, value }) => {
    const ids = Array.isArray(value) ? (value as string[]) : undefined
    const match = about(
      links.flatMap(({ id, subject }) =>
        !ids || ids.includes(id) ? [subject] : []
      )
    )
    return operator === 'has-none' || operator === 'is-empty'
      ? { NOT: match }
      : match
  }

/** Status updates of what the caller may read; drafts only for editors. */
export const updateList = resourceListHandlers<object, UpdateListRow>({
  resource: updateViews,
  model: () => prisma.statusUpdate,
  async where(request, { q }) {
    const access = await readable(request)
    if (!access) return { data: null, error: getError('projects/forbidden') }
    const contains = { contains: q, mode: 'insensitive' as const }
    const named = q
      ? access.subjects.filter(({ name }) =>
          name.toLowerCase().includes(q.toLowerCase())
        )
      : []
    return {
      data: {
        AND: [
          { tenantId: request.tenantId, deletedAt: null },
          about(access.subjects),
          canEditProjects(request.viewer) ? {} : STATUSES.published,
          q ? { OR: [{ body: contains }, about(named)] } : {},
        ],
      },
      error: null,
    }
  },
  async fieldMap(request, filter) {
    const { tenantId } = request
    const asked = new Set(filterConditions(filter).map(({ field }) => field))
    const subjects = (await readable(request))?.subjects ?? []
    const projects = subjects.filter(({ kind }) => kind === 'project')
    const initiatives = subjects.filter(({ kind }) => kind === 'initiative')
    const projectIds = projects.map(({ id }) => id)
    const [held, teams, leading] = await Promise.all([
      asked.has('project')
        ? prisma.initiativeProject.findMany({
            where: {
              tenantId,
              projectId: { in: projectIds },
              initiativeId: { in: initiatives.map(({ id }) => id) },
            },
            select: { projectId: true, initiativeId: true },
          })
        : [],
      asked.has('team')
        ? prisma.projectTeam.findMany({
            where: { tenantId, projectId: { in: projectIds } },
            select: { projectId: true, teamId: true },
          })
        : [],
      asked.has('team')
        ? prisma.initiative.findMany({
            where: { tenantId, id: { in: initiatives.map(({ id }) => id) } },
            select: { id: true, leadTeamId: true },
          })
        : [],
    ])
    // A private Team is never confirmed by filtering on it.
    const readableTeams = asked.has('team')
      ? await requestTeams(request)
      : new Map<string, string>()
    return {
      status: derivedCondition(STATUSES),
      health: { path: 'health' },
      about: { path: 'subjectType' },
      author: listCondition(ownColumn, 'authorUserId', true),
      publishedAt: dateColumn('publishedAt', true),
      followed: ({ value }): PrismaWhere =>
        about(subjects.filter(({ follow }) => follow === (value !== false))),
      project: throughSubjects([
        ...projects.map((subject) => ({ id: subject.id, subject })),
        ...held.map((link) => ({
          id: link.projectId,
          subject: { id: link.initiativeId, kind: 'initiative' as const },
        })),
      ]),
      team: throughSubjects(
        [
          ...teams.map((link) => ({
            id: link.teamId,
            subject: { id: link.projectId, kind: 'project' as const },
          })),
          ...leading.flatMap(({ id, leadTeamId }) =>
            leadTeamId
              ? [
                  {
                    id: leadTeamId,
                    subject: { id, kind: 'initiative' as const },
                  },
                ]
              : []
          ),
        ].filter(({ id }) => readableTeams.has(id))
      ),
    }
  },
  sortMap: {
    // Drafts have no publication date, so the newest writing comes first.
    createdAt: (direction) => [
      { createdAt: direction },
      { ordinal: direction },
    ],
    publishedAt: 'publishedAt',
  },
  groups: {
    health: 'health',
    about: 'subjectType',
    author: 'authorUserId',
    status: (where) =>
      Promise.all(
        Object.entries(STATUSES).map(async ([value, condition]) => ({
          value,
          count: await prisma.statusUpdate.count({
            where: { AND: [where, condition] },
          }),
        }))
      ),
  },
  options: async (request) => ({ team: await teamOptions(request) }),
  async items(request, ids) {
    const [rows, access] = await Promise.all([
      prisma.statusUpdate.findMany({
        where: { tenantId: request.tenantId, id: { in: ids } },
      }),
      readable(request),
    ])
    const subjects = new Map(
      access?.subjects.map((subject) => [subject.id, subject])
    )
    return rows.flatMap((row) => {
      const subject = subjects.get(row.subjectId)
      if (!subject) return []
      return [
        {
          id: row.id,
          subjectType: subject.kind,
          subjectId: subject.id,
          subjectName: subject.name,
          health: row.health,
          excerpt: row.body.slice(0, 400),
          authorUserId: row.authorUserId,
          publishedAt: nullableFromDbUnixSeconds(row.publishedAt),
          createdAt: fromDbUnixSeconds(row.createdAt),
          followed: subject.follow,
          directlyFollowed: subject.directlyFollowed,
        },
      ]
    })
  },
})
