import {
  NO_NAME_ACCESS,
  withRecordNames,
  type NameAccess,
} from '../../platform/activity-names.js'
import type { ProjectProgress } from '@876/projects/project-progress'
import { prisma } from '../../db/index.js'
import { getError } from '../../http/errors.js'
import { fromDbUnixSeconds } from '../../platform/timestamps.js'
import * as customFields from '../custom-fields/index.js'
import { openBlockedProjectIssuesWhere } from '../issues/issue-filter-query.js'
import * as labels from '../labels/index.js'
import * as tenants from '../tenants/index.js'
import { getProjectProgress } from './project-progress.service.js'
import * as repository from './projects.repository.js'
import {
  serializeProject,
  type SerializedProject,
} from './projects.serializers.js'

/** Every array in the overview is capped; `totals` carries the real counts. */
export const OVERVIEW_LIMITS = {
  teams: 20,
  members: 20,
  collaborators: 20,
  labels: 20,
  recentActivity: 10,
  initiatives: 10,
  blockers: 20,
} as const

export type ProjectOverview = {
  object: 'projects.project-overview'
  schemaVersion: 1
  project: SerializedProject
  teams: {
    teamId: string
    key: string
    name: string
    role: 'lead' | 'contributor'
  }[]
  members: { userId: string; role: string }[]
  collaborators: { membershipId: string; role: string }[]
  labels: labels.SerializedLabel[]
  progress: ProjectProgress
  initiatives: {
    object: 'projects.initiative-summary'
    id: string
    name: string
    slug: string
    status: string
    health: string
    parentInitiativeId: string | null
  }[]
  blockers: {
    id: string
    projectId: string
    blockedByProjectId: string
    createdAt: number
    blockedBy: {
      id: string
      key: string
      name: string
      slug: string
      status: string
      health: string
    }
  }[]
  recentActivity: {
    id: string
    eventType: string
    actorType: string
    actorId: string | null
    metadata: Record<string, unknown>
    createdAt: number
  }[]
  totals: {
    teams: number
    members: number
    collaborators: number
    labels: number
    initiatives: number
    /** Open Issues held up by a blocker that is not done, one count query. */
    blockedIssues: number
    blockers: number
  }
}

/**
 * One Project's coordination dashboard in a fixed number of queries, however
 * many Teams, members, Labels, Issues or Runs exist. Teams that are not open
 * are counted in `totals` but not named here; the Teams route applies the
 * per-caller visibility rules the overview cannot.
 */
type ActivityRow = {
  id: string
  eventType: string
  actorType: string
  actorId: string | null
  metadata: unknown
  createdAt: bigint
}

/** Overview history with the names of the records its changes point at. */
async function withActivityNames(
  tenantId: string,
  rows: readonly ActivityRow[],
  names: NameAccess
) {
  const named = await withRecordNames(
    tenantId,
    rows.map((row) => {
      const metadata = (row.metadata ?? {}) as Record<string, unknown>
      const text = (value: unknown) =>
        typeof value === 'string' ? value : null
      return {
        row,
        metadata,
        from: text(metadata.from),
        to: text(metadata.to),
      }
    }),
    { from: 'from', to: 'to' },
    names
  )
  return named.map(({ row, metadata, fromName, toName }) => ({
    id: row.id,
    eventType: row.eventType,
    actorType: row.actorType,
    actorId: row.actorId,
    metadata: {
      ...metadata,
      ...(fromName ? { fromName } : {}),
      ...(toName ? { toName } : {}),
    },
    createdAt: fromDbUnixSeconds(row.createdAt),
  }))
}

export async function getProjectOverview(
  organizationId: string,
  projectId: string,
  names: NameAccess = NO_NAME_ACCESS
) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const row = await repository.retrieve(tenant.id, projectId)
  if (!row) return { data: null, error: getError('projects/project-not-found') }
  const tenantId = tenant.id

  const [
    values,
    teams,
    teamTotal,
    members,
    memberTotal,
    collaborators,
    collaboratorTotal,
    entityLabels,
    activity,
    progress,
    memberOf,
    blockedIssues,
    blockers,
    blockerTotal,
  ] = await Promise.all([
    customFields.listCustomFieldValuesForTenant(tenantId, row.id),
    prisma.projectTeam.findMany({
      where: {
        tenantId,
        projectId: row.id,
        team: { is: { accessMode: 'open' } },
      },
      select: {
        teamId: true,
        role: true,
        team: { select: { key: true, name: true } },
      },
      orderBy: [{ role: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      take: OVERVIEW_LIMITS.teams,
    }),
    prisma.projectTeam.count({ where: { tenantId, projectId: row.id } }),
    prisma.projectMember.findMany({
      where: { tenantId, projectId: row.id, userId: { not: null } },
      select: { userId: true, role: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: OVERVIEW_LIMITS.members,
    }),
    prisma.projectMember.count({
      where: { tenantId, projectId: row.id, userId: { not: null } },
    }),
    prisma.projectMember.findMany({
      where: { tenantId, projectId: row.id, membershipId: { not: null } },
      select: { membershipId: true, role: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: OVERVIEW_LIMITS.collaborators,
    }),
    prisma.projectMember.count({
      where: { tenantId, projectId: row.id, membershipId: { not: null } },
    }),
    labels.listEntityLabels(
      tenantId,
      'project',
      row.id,
      OVERVIEW_LIMITS.labels
    ),
    prisma.activityEvent.findMany({
      where: { tenantId, entityType: 'project', entityId: row.id },
      orderBy: [{ createdAt: 'desc' }, { ordinal: 'desc' }],
      take: OVERVIEW_LIMITS.recentActivity,
    }),
    getProjectProgress(tenantId, row.id, { verifiedOwned: true }),
    // Dynamic import: initiatives depends on this module.
    import('../initiatives/index.js').then((initiatives) =>
      initiatives.initiativesOfProject(
        tenantId,
        row.id,
        OVERVIEW_LIMITS.initiatives
      )
    ),
    prisma.issue.count({
      where: openBlockedProjectIssuesWhere(tenantId, row.id),
    }),
    prisma.projectDependency.findMany({
      where: { tenantId, projectId: row.id },
      include: {
        blockedByProject: {
          select: {
            id: true,
            key: true,
            name: true,
            slug: true,
            status: true,
            health: true,
          },
        },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: OVERVIEW_LIMITS.blockers,
    }),
    prisma.projectDependency.count({
      where: { tenantId, projectId: row.id },
    }),
  ])

  // Dynamic import: coordination depends on this module.
  const coordination = await import('../coordination/index.js')
  const cadence = await coordination.getSubjectCadenceStatesMany(
    tenantId,
    'project',
    [row]
  )

  return {
    data: {
      object: 'projects.project-overview',
      schemaVersion: 1,
      project: serializeProject(row, undefined, values, cadence.get(row.id)),
      teams: teams.map((entry) => ({
        teamId: entry.teamId,
        key: entry.team.key,
        name: entry.team.name,
        role: entry.role as 'lead' | 'contributor',
      })),
      members: members
        .filter((entry): entry is { userId: string; role: string } => entry.userId !== null)
        .map((entry) => ({ userId: entry.userId, role: entry.role })),
      collaborators: collaborators
        .filter((entry): entry is { membershipId: string; role: string } => entry.membershipId !== null)
        .map((entry) => ({ membershipId: entry.membershipId, role: entry.role })),
      labels: entityLabels.labels,
      progress: progress!,
      initiatives: memberOf.items,
      blockers: blockers.map((entry) => ({
        id: entry.id,
        projectId: entry.projectId,
        blockedByProjectId: entry.blockedByProjectId,
        createdAt: fromDbUnixSeconds(entry.createdAt),
        blockedBy: entry.blockedByProject,
      })),
      recentActivity: await withActivityNames(tenantId, activity, names),
      totals: {
        teams: teamTotal,
        members: memberTotal,
        collaborators: collaboratorTotal,
        labels: entityLabels.total,
        initiatives: memberOf.total,
        blockedIssues,
        blockers: blockerTotal,
      },
    } satisfies ProjectOverview,
    error: null,
  }
}
