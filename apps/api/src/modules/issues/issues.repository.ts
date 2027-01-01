import type { ActivityFilter } from '@876/projects/activity-kinds'
import {
  beforeActivity,
  mergeNewest,
  newestFirst,
  type ActivityBound,
} from '../../platform/activity-filter.js'
import {
  completedIssueCursorWhere,
  completedIssueOrder,
} from './issues.completed-order.js'
import type { IssueOrder } from './issues.schemas.js'
import { issueLabelTermWhere } from './label-term-where.js'
import { DEFAULT_BRANCH_FORMAT } from '@876/projects/branch-name'
import type { ViewSort } from '@876/projects/views'
import { generateId } from '../../platform/ids.js'
import { prisma } from '../../db/index.js'
import { liveClaimWhere } from '../issue-claims/issue-claim.reads.js'
import type { LabelRow } from '../labels/labels.serializers.js'
import { resolveForProject } from '../preferences/index.js'
import {
  AUTO_ASSIGN_AGENT_WORK_PREFERENCE,
  AUTO_ASSIGN_AGENT_WORK_SETTING_KEY,
} from './issues.auto-assignee.js'
import type { IssueEventRow, IssueRow } from './issues.serializers.js'
import type { DependencyOrderChecks } from './issue-dependency-order.js'
import { lockLiveGoal } from '../work-structure/goal-lock.js'

export function getTriageSettings(tenantId: string, teamId: string) {
  return prisma.team.findFirst({
    where: { tenantId, id: teamId },
    select: { triageEnabled: true, triageApiEnabled: true },
  })
}

export function findTriageMember(
  tenantId: string,
  teamId: string,
  membershipId: string
) {
  return prisma.teamMembership.findFirst({
    where: { tenantId, teamId, membershipId, status: 'active' },
    select: { id: true },
  })
}

export function findTriageState(tenantId: string, teamId: string) {
  return prisma.workflowState.findFirst({
    where: { tenantId, teamId, category: 'triage', archivedAt: null },
    orderBy: [{ position: 'asc' }, { key: 'asc' }],
  })
}

export type ListIssuesOptions = {
  /** Conditions of a list view, already compiled. */
  viewWhere?: Record<string, unknown>
  /** A view sort no named order can page, ranked here instead. */
  rankedSort?: ViewSort
  github?: 'linked' | 'not-linked' | 'open' | 'closed'
  project?: string
  team?: string
  goalId?: string
  cycleId?: string
  releaseId?: string
  typeKey?: string
  workKind?: string[]
  statusIds?: string[]
  status?: string[]
  priority?: string[]
  assignee?: string
  label?: string[]
  parent?: string
  q?: string
  updatedSince?: number
  includeDeleted: boolean
  includeArchived?: boolean
  creator?: string
  claimed?: boolean
  order: IssueOrder
  limit: number
  startingAfter?: string
  endingBefore?: string
  /** The cursor must itself be in the list; otherwise the page is empty. */
  strictCursor?: boolean
  readableProjectIds?: readonly string[]
  readableTeamIds?: readonly string[]
  allowUnassignedWorkspace?: boolean
  requireTeam?: boolean
  issueIds?: readonly string[]
  excludeIssueIds?: readonly string[]
}

export type CountIssuesOptions = {
  viewWhere?: Record<string, unknown>
  github?: 'linked' | 'not-linked' | 'open' | 'closed'
  project?: string
  team?: string
  goalId?: string
  cycleId?: string
  releaseId?: string
  typeKey?: string
  workKind?: string[]
  statusIds?: string[]
  status?: string[]
  priority?: string[]
  assignee?: string
  label?: string[]
  parent?: string
  q?: string
  updatedSince?: number
  includeDeleted: boolean
  includeArchived?: boolean
  creator?: string
  claimed?: boolean
  readableProjectIds?: readonly string[]
  readableTeamIds?: readonly string[]
  allowUnassignedWorkspace?: boolean
  requireTeam?: boolean
  issueIds?: readonly string[]
  excludeIssueIds?: readonly string[]
}

export type CreateIssueParams = {
  id: string
  tenantId: string
  projectId: string | null
  teamId?: string | null
  number: number
  identifier: string
  title: string
  summary?: string | null
  description?: string | null
  descriptionProvenance?: string | null
  templateId?: string | null
  templateVersion?: number | null
  status: string
  workflowStateId: string
  typeKey: string
  workItemTypeId?: string | null
  workKind?: string | null
  goalId?: string | null
  taskListId?: string | null
  cycleId?: string | null
  releaseId?: string | null
  introducedInReleaseId?: string | null
  priority: string
  assigneeUserId?: string | null
  creatorUserId?: string | null
  creatorActorType?: string
  creatorActorId?: string | null
  parentIssueId?: string | null
  estimate?: number | null
  dueDate?: bigint | null
  plannedStartDate?: bigint | null
  plannedFinishDate?: bigint | null
  plannedDurationMinutes?: number | null
  percentComplete?: number | null
  position: number
  startedAt?: bigint | null
  completedAt?: bigint | null
  canceledAt?: bigint | null
  createdAt: bigint
  updatedAt: bigint
}

export type CreateEventParams = {
  id: string
  tenantId: string
  issueId: string
  actorUserId?: string | null
  actorType?: 'user' | 'agent' | 'system'
  actorId?: string | null
  type: string
  fromValue?: string | null
  toValue?: string | null
  metadata?: Prisma.InputJsonValue
  createdAt: bigint
}

export type UpdateIssueParams = {
  projectId?: string | null
  number?: number
  identifier?: string
  clientVisible?: boolean
  teamId?: string
  title?: string
  summary?: string | null
  description?: string | null
  descriptionProvenance?: string | null
  status?: string
  workflowStateId?: string
  typeKey?: string
  workItemTypeId?: string | null
  workKind?: string | null
  goalId?: string | null
  taskListId?: string | null
  cycleId?: string | null
  releaseId?: string | null
  introducedInReleaseId?: string | null
  priority?: string
  assigneeUserId?: string | null
  creatorUserId?: string | null
  creatorActorType?: string
  creatorActorId?: string | null
  parentIssueId?: string | null
  estimate?: number | null
  dueDate?: bigint | null
  plannedStartDate?: bigint | null
  plannedFinishDate?: bigint | null
  plannedDurationMinutes?: number | null
  percentComplete?: number | null
  position?: number
  startedAt?: bigint | null
  completedAt?: bigint | null
  canceledAt?: bigint | null
  archivedAt?: bigint | null
  updatedAt: bigint
}

export type IssueNumberAllocation = {
  projectId: string | null
  teamId?: string
  key: string
  number: number
}

export type IssueTransactionClient = Prisma.TransactionClient

export type IssueOrderScopeRow = {
  id: string
  identifier: string
  position: number
}

/** Manual order is scoped to the tenant, project and parent issue. */
export async function listIssueOrderScope(
  tenantId: string,
  projectId: string | null,
  parentIssueId: string | null,
  excludeIssueId: string | null,
  client: Pick<typeof prisma, 'issue'> = prisma
): Promise<IssueOrderScopeRow[]> {
  return client.issue.findMany({
    where: {
      tenantId,
      projectId,
      parentIssueId,
      deletedAt: null,
      archivedAt: null,
      ...(excludeIssueId ? { id: { not: excludeIssueId } } : {}),
    },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, identifier: true, position: true },
  })
}

export type TransactionRepo = {
  transactionClient: IssueTransactionClient
  retrieveIssueForUpdate: (
    tenantId: string,
    issueRef: string
  ) => Promise<IssueRow | null>
  allocateIssueNumber: (
    projectId: string,
    teamId?: string
  ) => Promise<IssueNumberAllocation | null>
  allocateWorkspaceIssueNumber: (
    tenantId: string,
    teamId?: string
  ) => Promise<IssueNumberAllocation | null>
  createIssue: (params: CreateIssueParams) => Promise<IssueRow>
  createEvent: (params: CreateEventParams) => Promise<IssueEventRow>
  setLabels: (
    tenantId: string,
    issueId: string,
    labelIds: string[]
  ) => Promise<void>
  updateIssue: (issueId: string, params: UpdateIssueParams) => Promise<IssueRow>
  recordIdentifierAlias: (
    tenantId: string,
    issueId: string,
    identifier: string,
    createdAt: bigint
  ) => Promise<void>
  syncProjectIssueNumber: (tenantId: string, projectId: string) => Promise<void>
  teamIsActiveOnProject: (projectId: string, teamId: string) => Promise<boolean>
}

const MAX_ISSUE_SEARCH_TERMS = 8

/** A quoted span is one phrase; everything else splits at whitespace. */
function issueSearchTerms(query: string): string[] {
  const terms: string[] = []
  for (const match of query.matchAll(/"([^"]*)"|([^\s"]+)/g)) {
    const term = (match[1] ?? match[2] ?? '').trim()
    if (term) terms.push(term)
    if (terms.length === MAX_ISSUE_SEARCH_TERMS) break
  }
  return terms
}

function issueSearchTermWhere(term: string) {
  return {
    OR: [
      { title: { contains: term, mode: 'insensitive' } },
      { identifier: { contains: term, mode: 'insensitive' } },
      { description: { contains: term, mode: 'insensitive' } },
    ],
  }
}

export function buildWhereClause(
  tenantId: string,
  options: {
    viewWhere?: Record<string, unknown>
    github?: 'linked' | 'not-linked' | 'open' | 'closed'
    project?: string
    team?: string
    goalId?: string
    cycleId?: string
    releaseId?: string
    typeKey?: string
    workKind?: string[]
    statusIds?: string[]
    status?: string[]
    priority?: string[]
    assignee?: string
    label?: string[]
    parent?: string
    q?: string
    updatedSince?: number
    includeDeleted?: boolean
    includeArchived?: boolean
    creator?: string
    claimed?: boolean
    readableProjectIds?: readonly string[]
    readableTeamIds?: readonly string[]
    allowUnassignedWorkspace?: boolean
    requireTeam?: boolean
    issueIds?: readonly string[]
    excludeIssueIds?: readonly string[]
  }
) {
  const where: Record<string, unknown> = { tenantId }
  if (options.issueIds || options.excludeIssueIds)
    where.id = {
      ...(options.issueIds ? { in: [...options.issueIds] } : {}),
      ...(options.excludeIssueIds
        ? { notIn: [...options.excludeIssueIds] }
        : {}),
    }

  if (!options.includeDeleted) where.deletedAt = null
  if (!options.includeArchived) where.archivedAt = null
  if (options.creator) where.creatorUserId = options.creator
  if (options.claimed !== undefined)
    where.claims = options.claimed
      ? { some: liveClaimWhere }
      : { none: liveClaimWhere }
  if (options.github) {
    const external = {
      tenantId,
      provider: 'github',
      ...(options.github === 'open' || options.github === 'closed'
        ? { externalState: options.github }
        : {}),
    }
    where.externalWorkItems =
      options.github === 'not-linked' ? { none: external } : { some: external }
  }

  if (options.project) {
    if (options.project.startsWith('prj_')) {
      where.projectId = options.project
    } else {
      where.project = {
        key: {
          equals: options.project,
          mode: 'insensitive',
        },
      }
    }
  }
  if (options.team) where.teamId = options.team

  if (options.statusIds?.length)
    where.workflowStateId = { in: options.statusIds }
  if (options.status && options.status.length > 0)
    where.status = { in: options.status }
  if (options.goalId) where.goalId = options.goalId
  if (options.cycleId) where.cycleId = options.cycleId
  if (options.releaseId) where.releaseId = options.releaseId
  if (options.typeKey) where.typeKey = options.typeKey
  if (options.workKind && options.workKind.length > 0)
    where.workKind = { in: options.workKind }
  if (options.priority && options.priority.length > 0)
    where.priority = { in: options.priority }

  if (options.assignee !== undefined)
    where.assigneeUserId = options.assignee === 'none' ? null : options.assignee
  if (options.parent !== undefined)
    where.parentIssueId = options.parent === 'none' ? null : options.parent
  if (options.updatedSince !== undefined)
    where.updatedAt = { gte: BigInt(options.updatedSince) }

  const andConditions: Array<Record<string, unknown>> = []

  if (options.q) {
    for (const term of issueSearchTerms(options.q))
      andConditions.push(issueSearchTermWhere(term))
  }

  if (options.label && options.label.length > 0) {
    const labelOrConditions = options.label.map((term) =>
      issueLabelTermWhere(term)
    )
    andConditions.push({
      labels: {
        some: {
          OR: labelOrConditions,
        },
      },
    })
  }

  if (options.readableProjectIds !== undefined) {
    const projectMatch = { projectId: { in: [...options.readableProjectIds] } }
    if (options.allowUnassignedWorkspace !== false) {
      andConditions.push({ OR: [projectMatch, { projectId: null }] })
    } else if (options.readableTeamIds !== undefined) {
      andConditions.push({
        OR: [
          projectMatch,
          { projectId: null, teamId: { in: [...options.readableTeamIds] } },
        ],
      })
    } else {
      andConditions.push(projectMatch)
    }
  }
  if (options.readableTeamIds !== undefined) {
    if (
      options.requireTeam === true ||
      (options.requireTeam === undefined &&
        options.readableProjectIds === undefined)
    ) {
      andConditions.push({ teamId: { in: [...options.readableTeamIds] } })
    } else {
      andConditions.push({
        OR: [
          { teamId: null },
          { teamId: { in: [...options.readableTeamIds] } },
        ],
      })
    }
  }
  if (options.viewWhere) andConditions.push(options.viewWhere)
  if (andConditions.length > 0) where.AND = andConditions
  return where
}

function getOrderBy(order: IssueOrder, backwards = false) {
  switch (order) {
    case 'manual':
      return [{ position: 'asc' as const }, { createdAt: 'asc' as const }]
    case 'created':
      return [{ createdAt: 'desc' as const }, { id: 'desc' as const }]
    case 'completed':
      return completedIssueOrder(backwards)
    case 'priority':
    case 'updated':
    default:
      return [{ updatedAt: 'desc' as const }, { id: 'desc' as const }]
  }
}

/** What a listed Issue carries besides its own columns. */
const ISSUE_LIST_INCLUDE = {
  externalWorkItems: {
    select: {
      provider: true,
      repositoryName: true,
      externalNumber: true,
      externalType: true,
      externalState: true,
      url: true,
    },
  },
  project: {
    select: { key: true },
  },
} as const

const PRIORITY_ORDER: Record<string, number> = {
  urgent: 1,
  high: 2,
  medium: 3,
  low: 4,
  none: 5,
}

type RankedIssue = {
  id: string
  priority: string
  position: number
  createdAt: bigint
  updatedAt: bigint
  completedAt: bigint | null
}

function rankValue(row: RankedIssue, field: string) {
  if (field === 'priority') return PRIORITY_ORDER[row.priority] ?? 6
  return row[field as 'position' | 'createdAt' | 'updatedAt' | 'completedAt']
}

/** Orders by each sort rule, empty values last, then by ID so ties are stable. */
export function compareIssues(sort: ViewSort) {
  return (a: RankedIssue, b: RankedIssue) => {
    for (const { field, direction } of sort) {
      const left = rankValue(a, field)
      const right = rankValue(b, field)
      if (left === right) continue
      if (left === null) return 1
      if (right === null) return -1
      return (left < right ? -1 : 1) * (direction === 'asc' ? 1 : -1)
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  }
}

/**
 * One page of a sort the database cannot page by cursor, such as priority
 * rank. Every matching row's sort columns are read, ordered and then sliced.
 */
async function listRanked(
  where: Record<string, unknown>,
  options: ListIssuesOptions,
  sort: ViewSort
): Promise<IssueRow[]> {
  const ranked = (
    await prisma.issue.findMany({
      where,
      select: {
        id: true,
        priority: true,
        position: true,
        createdAt: true,
        updatedAt: true,
        completedAt: true,
      },
    })
  ).sort(compareIssues(sort))

  const cursorId = options.startingAfter ?? options.endingBefore
  const at = cursorId ? ranked.findIndex((row) => row.id === cursorId) : -1
  if (cursorId && at < 0) return []

  const backwards = !options.startingAfter && Boolean(options.endingBefore)
  const page = backwards
    ? ranked.slice(Math.max(at - options.limit - 1, 0), at)
    : ranked.slice(at + 1, at + options.limit + 2)
  const order = new Map(page.map((row, index) => [row.id, index]))
  const rows = (await prisma.issue.findMany({
    where: { AND: [where, { id: { in: page.map((row) => row.id) } }] },
    include: ISSUE_LIST_INCLUDE,
  })) as unknown as IssueRow[]
  return rows.sort((a, b) => order.get(a.id)! - order.get(b.id)!)
}

export async function list(
  tenantId: string,
  options: ListIssuesOptions
): Promise<IssueRow[]> {
  let where = buildWhereClause(tenantId, options)
  if (options.rankedSort) return listRanked(where, options, options.rankedSort)
  const cursorId = options.startingAfter ?? options.endingBefore
  const completedOrder = options.order === 'completed'
  const backwards = !options.startingAfter && Boolean(options.endingBefore)
  if (cursorId) {
    if (completedOrder) {
      const anchor = await prisma.issue.findFirst({
        where: { AND: [where, { id: cursorId }] },
        select: { id: true, completedAt: true },
      })
      if (!anchor) return []
      where = { AND: [where, completedIssueCursorWhere(anchor, backwards)] }
    } else if (
      !(await prisma.issue.findFirst({
        where: options.strictCursor
          ? { AND: [where, { id: cursorId }] }
          : { tenantId, id: cursorId },
        select: { id: true },
      }))
    ) {
      return []
    }
  }

  const rows = await prisma.issue.findMany({
    where,
    cursor: !completedOrder && cursorId ? { id: cursorId } : undefined,
    skip: !completedOrder && cursorId ? 1 : 0,
    take:
      !completedOrder && options.endingBefore
        ? -(options.limit + 1)
        : options.limit + 1,
    orderBy: getOrderBy(options.order, backwards),
    include: ISSUE_LIST_INCLUDE,
  })

  const issueRows = rows as unknown as IssueRow[]

  if (options.order === 'priority') {
    issueRows.sort((a, b) => {
      const rankA = PRIORITY_ORDER[a.priority] ?? 6
      const rankB = PRIORITY_ORDER[b.priority] ?? 6
      if (rankA !== rankB) return rankA - rankB
      return Number(BigInt(b.updatedAt) - BigInt(a.updatedAt))
    })
  }

  return completedOrder && backwards ? issueRows.reverse() : issueRows
}

export async function count(
  tenantId: string,
  options: CountIssuesOptions
): Promise<number> {
  return prisma.issue.count({ where: buildWhereClause(tenantId, options) })
}

export async function retrieve(
  tenantId: string,
  id: string
): Promise<IssueRow | null> {
  const row = await prisma.issue.findFirst({
    where: { tenantId, id },
    include: {
      externalWorkItems: {
        select: {
          provider: true,
          repositoryName: true,
          externalNumber: true,
          externalType: true,
          externalState: true,
          url: true,
        },
      },
      project: { select: { key: true } },
      labels: {
        include: { label: true },
        orderBy: { label: { name: 'asc' } },
      },
      _count: { select: { children: true } },
    },
  })
  return row as unknown as IssueRow | null
}

export async function retrieveByIdentifier(
  tenantId: string,
  identifier: string
): Promise<IssueRow | null> {
  const canonical = await prisma.issue.findUnique({
    where: { tenantId_identifier: { tenantId, identifier } },
    include: {
      externalWorkItems: {
        select: {
          provider: true,
          repositoryName: true,
          externalNumber: true,
          externalType: true,
          externalState: true,
          url: true,
        },
      },
      project: { select: { key: true } },
      labels: {
        include: { label: true },
        orderBy: { label: { name: 'asc' } },
      },
      _count: { select: { children: true } },
    },
  })
  if (canonical) return canonical as unknown as IssueRow
  const alias = await prisma.issueIdentifierAlias.findUnique({
    where: { tenantId_identifier: { tenantId, identifier } },
    select: { issueId: true },
  })
  return alias ? retrieve(tenantId, alias.issueId) : null
}

export async function retrieveByRef(
  tenantId: string,
  ref: string
): Promise<IssueRow | null> {
  return ref.startsWith('iss_')
    ? retrieve(tenantId, ref)
    : retrieveByIdentifier(tenantId, ref.toUpperCase())
}

export async function listEvents(
  tenantId: string,
  issueId: string,
  query: { limit?: number; starting_after?: string } = {}
): Promise<IssueEventRow[]> {
  if (
    query.starting_after &&
    !(await prisma.issueEvent.findFirst({
      where: { id: query.starting_after, tenantId, issueId },
      select: { id: true },
    }))
  )
    return []
  const rows = await prisma.issueEvent.findMany({
    where: { tenantId, issueId },
    orderBy: [{ createdAt: 'asc' }, { ordinal: 'asc' }],
    take: (query.limit ?? 100) + 1,
    ...(query.starting_after
      ? { cursor: { id: query.starting_after }, skip: 1 }
      : {}),
  })
  return rows as unknown as IssueEventRow[]
}

/** The `type` a comment takes in an Issue's history. */
const COMMENT_HISTORY_TYPE = 'comment.added'

/**
 * One Issue's events and comments, newest first. `startingAfter` is the id of
 * the last row of the previous page, from either table.
 */
export async function listHistory(
  tenantId: string,
  issueId: string,
  query: {
    kind: ActivityFilter
    actor?: string
    limit: number
    startingAfter?: string
  }
): Promise<IssueEventRow[]> {
  let bound: ActivityBound | null = null
  if (query.startingAfter) {
    const where = { id: query.startingAfter, tenantId, issueId }
    const select = { id: true, createdAt: true }
    bound =
      (await prisma.issueEvent.findFirst({ where, select })) ??
      (await prisma.comment.findFirst({ where, select }))
    if (!bound) return []
  }
  const take = query.limit + 1
  const agents = query.kind === 'agents' ? { actorType: 'agent' } : {}

  const events =
    query.kind === 'comments'
      ? []
      : await prisma.issueEvent.findMany({
          where: {
            tenantId,
            issueId,
            ...agents,
            AND: [
              beforeActivity(bound),
              query.actor
                ? {
                    OR: [
                      { actorUserId: query.actor },
                      { actorId: query.actor },
                    ],
                  }
                : {},
            ],
          },
          orderBy: newestFirst,
          take,
        })
  const comments =
    query.kind === 'changes'
      ? []
      : await prisma.comment.findMany({
          where: {
            tenantId,
            issueId,
            deletedAt: null,
            ...agents,
            AND: [
              beforeActivity(bound),
              query.actor
                ? {
                    OR: [
                      { authorUserId: query.actor },
                      { actorId: query.actor },
                    ],
                  }
                : {},
            ],
          },
          orderBy: newestFirst,
          take,
          select: {
            id: true,
            tenantId: true,
            issueId: true,
            authorUserId: true,
            actorType: true,
            actorId: true,
            createdAt: true,
          },
        })

  return mergeNewest<IssueEventRow & { createdAt: bigint }>(
    [
      ...(events as unknown as (IssueEventRow & { createdAt: bigint })[]),
      ...comments.map((comment) => ({
        id: comment.id,
        tenantId: comment.tenantId,
        issueId: comment.issueId,
        actorUserId: comment.authorUserId,
        actorType: comment.actorType ?? 'user',
        actorId: comment.actorId,
        type: COMMENT_HISTORY_TYPE,
        fromValue: null,
        toValue: null,
        metadata: null,
        createdAt: comment.createdAt,
      })),
    ],
    take
  )
}

export async function deleteIssueWithActivity(
  tenantId: string,
  id: string,
  timestamp: bigint,
  hard: boolean,
  actor: Pick<CreateEventParams, 'actorType' | 'actorId' | 'actorUserId'>
): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const repo = createIssueTransaction(tx)
    const issue = await repo.retrieveIssueForUpdate(tenantId, id)
    if (!issue || issue.deletedAt !== null) return false
    await repo.createEvent({
      id: generateId('issueEvent'),
      tenantId,
      issueId: id,
      ...actor,
      type: 'deleted',
      createdAt: timestamp,
    })
    if (hard) {
      const comments = await tx.comment.findMany({
        where: { tenantId, issueId: id },
        select: { id: true },
      })
      await tx.reaction.deleteMany({
        where: {
          tenantId,
          subjectType: 'issue_comment',
          subjectId: { in: comments.map((comment) => comment.id) },
        },
      })
      await tx.issue.delete({ where: { id } })
    } else
      await tx.issue.update({
        where: { id },
        data: {
          deletedAt: timestamp,
          updatedAt: timestamp,
          revision: { increment: 1 },
        },
      })
    return true
  })
}

export async function getBatchEnrichment(issueIds: string[]): Promise<
  Map<
    string,
    {
      labels: LabelRow[]
      commentCount: number
      subIssueCount: number
    }
  >
> {
  const map = new Map<
    string,
    {
      labels: LabelRow[]
      commentCount: number
      subIssueCount: number
    }
  >()

  if (issueIds.length === 0) return map

  for (const id of issueIds)
    map.set(id, { labels: [], commentCount: 0, subIssueCount: 0 })

  const commentCounts = await prisma.comment.groupBy({
    by: ['issueId'],
    where: { issueId: { in: issueIds }, deletedAt: null },
    _count: { id: true },
  })
  for (const countRow of commentCounts) {
    const entry = map.get(countRow.issueId)
    if (entry) entry.commentCount = countRow._count.id
  }

  const subIssueCounts = await prisma.issue.groupBy({
    by: ['parentIssueId'],
    where: { parentIssueId: { in: issueIds }, deletedAt: null },
    _count: { id: true },
  })
  for (const countRow of subIssueCounts) {
    if (!countRow.parentIssueId) continue
    const entry = map.get(countRow.parentIssueId)
    if (entry) entry.subIssueCount = countRow._count.id
  }

  const issueLabels = await prisma.issueLabel.findMany({
    where: { issueId: { in: issueIds } },
    include: { label: true },
    orderBy: { label: { name: 'asc' } },
  })
  for (const issueLabel of issueLabels) {
    const entry = map.get(issueLabel.issueId)
    if (entry) entry.labels.push(issueLabel.label as LabelRow)
  }

  return map
}

export type DueIssueRow = {
  id: string
  tenantId: string
  projectId: string | null
  status: string
  dueDate: bigint | null
}

export async function listIssuesDueBetween(
  tenantId: string,
  from: bigint,
  to: bigint
): Promise<DueIssueRow[]> {
  return prisma.issue.findMany({
    where: {
      tenantId,
      deletedAt: null,
      dueDate: { gte: from, lte: to },
      archivedAt: null,
    },
    select: {
      id: true,
      tenantId: true,
      projectId: true,
      status: true,
      dueDate: true,
    },
    orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
  })
}

export async function readDependencyDateChecks(
  tx: IssueTransactionClient,
  input: {
    tenantId: string
    projectId: string
    issueId: string
    teamId: string | null
  }
) {
  const { tenantId, projectId, issueId, teamId } = input
  const project = await tx.project.findFirst({
    where: { tenantId, id: projectId, archivedAt: null },
    select: { dependencyConflictMode: true },
  })
  if (!project || project.dependencyConflictMode === 'off') return null

  // Serialize participating date writes for the same project.
  const [locked] = await tx.$queryRaw<{ mode: string }[]>`
    SELECT dependency_conflict_mode AS mode
    FROM projects_projects
    WHERE id = ${projectId} AND tenant_id = ${tenantId} AND archived_at IS NULL
    FOR NO KEY UPDATE
  `
  if (locked?.mode !== 'strict' && locked?.mode !== 'advisory') return null
  const scope = { tenantId, projectId, teamId, deletedAt: null }
  const selectDates = {
    plannedStartDate: true,
    plannedFinishDate: true,
  } as const
  const edges = await tx.issueDependency.findMany({
    where: {
      tenantId,
      OR: [
        { predecessorIssueId: issueId, successor: scope },
        { successorIssueId: issueId, predecessor: scope },
      ],
    },
    select: {
      predecessorIssueId: true,
      type: true,
      lagMinutes: true,
      predecessor: { select: selectDates },
      successor: { select: selectDates },
    },
  })
  return { mode: locked.mode, edges }
}

/** The organization's dependency-order policy and the Issue's live predecessors. */
export async function readDependencyOrderChecks(
  tx: IssueTransactionClient,
  input: { tenantId: string; issueId: string }
): Promise<DependencyOrderChecks | null> {
  const { tenantId, issueId } = input
  const edges = await tx.issueDependency.findMany({
    where: {
      tenantId,
      successorIssueId: issueId,
      predecessor: { deletedAt: null },
    },
    select: {
      type: true,
      satisfiedWhen: true,
      predecessor: {
        select: {
          id: true,
          identifier: true,
          title: true,
          status: true,
          teamId: true,
        },
      },
    },
    orderBy: { createdAt: 'asc' },
  })
  if (edges.length === 0) return null
  const tenant = await tx.tenant.findUnique({
    where: { id: tenantId },
    select: { dependencyOrderPolicy: true },
  })
  return {
    policy: tenant?.dependencyOrderPolicy === 'block' ? 'block' : 'warn',
    edges,
  }
}

export function createIssueTransaction(
  txPrisma: IssueTransactionClient
): TransactionRepo {
  const transactionClient = txPrisma
  const txRepo: TransactionRepo = {
    transactionClient,
    retrieveIssueForUpdate: async (tenantId, issueRef) => {
      const byId = issueRef.startsWith('iss_')
      await txPrisma.$queryRaw`SELECT id FROM projects_issues WHERE tenant_id = ${tenantId}
        AND ((${byId} AND id = ${issueRef}) OR (NOT ${byId} AND identifier = ${issueRef.toUpperCase()})) FOR UPDATE`
      return (await txPrisma.issue.findFirst({
        where: {
          tenantId,
          ...(byId ? { id: issueRef } : { identifier: issueRef.toUpperCase() }),
        },
        include: {
          project: { select: { key: true } },
          labels: { include: { label: true } },
        },
      })) as IssueRow | null
    },
    allocateIssueNumber: async (
      projectId: string,
      requestedTeamId?: string
    ) => {
      const project = await txPrisma.project.findUnique({
        where: { id: projectId },
        select: { id: true, tenantId: true, key: true },
      })
      if (!project) return null
      const association = await txPrisma.projectTeam.findFirst({
        where: {
          tenantId: project.tenantId,
          projectId,
          ...(requestedTeamId ? { teamId: requestedTeamId } : { role: 'lead' }),
        },
        select: { teamId: true },
      })
      if (requestedTeamId && !association) return null
      if (association) {
        // Team-owned Issues draw from the Team key's prefix sequence.
        const team = await txPrisma.team.findFirst({
          where: {
            tenantId: project.tenantId,
            id: association.teamId,
            status: 'active',
          },
          select: { id: true, key: true },
        })
        if (!team) return null
        const allocation = await allocatePrefix(
          txPrisma,
          project.tenantId,
          team.key,
          { projectId: project.id, teamId: team.id }
        )
        if (!allocation) return null
        return {
          ...allocation,
          projectId: project.id,
          teamId: team.id,
        }
      }
      const allocation = await allocatePrefix(
        txPrisma,
        project.tenantId,
        project.key,
        { projectId: project.id }
      )
      if (!allocation) return null
      return { ...allocation, projectId: project.id }
    },
    allocateWorkspaceIssueNumber: async (tenantId: string, teamId?: string) => {
      if (teamId) {
        const team = await txPrisma.team.findFirst({
          where: { tenantId, id: teamId, status: 'active' },
          select: { id: true, key: true },
        })
        if (!team) return null
        const allocation = await allocatePrefix(txPrisma, tenantId, team.key, {
          teamId: team.id,
        })
        if (!allocation) return null
        return {
          ...allocation,
          projectId: null,
          teamId: team.id,
        }
      }
      const tenant = await txPrisma.tenant.findUniqueOrThrow({
        where: { id: tenantId },
      })
      const allocation = await allocatePrefix(
        txPrisma,
        tenantId,
        tenant.issuePrefix || 'ISS'
      )
      if (!allocation) return null
      return {
        ...allocation,
        projectId: null,
      }
    },
    createIssue: async (params: CreateIssueParams) => {
      const row = await txPrisma.issue.create({
        data: params,
        include: { project: { select: { key: true } } },
      })
      // Canonical identifiers and future aliases share one lookup path. Keep
      // the canonical name in the alias table for every new Issue, including
      // legacy Project-owned Issues during the migration bridge.
      await txPrisma.issueIdentifierAlias.create({
        data: {
          id: generateId('issueIdentifierAlias'),
          tenantId: params.tenantId,
          issueId: params.id,
          identifier: params.identifier,
          createdAt: params.createdAt,
        },
      })
      return row as unknown as IssueRow
    },
    createEvent: async (params: CreateEventParams) => {
      const actorType =
        params.actorType ?? (params.actorUserId ? 'user' : 'system')
      const actorId = params.actorId ?? params.actorUserId ?? null
      const row = await txPrisma.issueEvent.create({
        data: { ...params, actorType, actorId },
      })
      const event =
        params.type === 'assigned' || params.type === 'unassigned'
          ? 'assignee-changed'
          : params.type
      await txPrisma.activityEvent.create({
        data: {
          id: params.id,
          tenantId: params.tenantId,
          actorType,
          actorId,
          entityType: 'issue',
          entityId: params.issueId,
          eventType: `issue.${event.replaceAll('-', '_')}`,
          metadata: {
            from: params.fromValue?.slice(0, 500) ?? null,
            to: params.toValue?.slice(0, 500) ?? null,
          },
          createdAt: params.createdAt,
        },
      })
      return row as unknown as IssueEventRow
    },
    setLabels: async (
      tenantId: string,
      issueId: string,
      labelIds: string[]
    ) => {
      await txPrisma.issueLabel.deleteMany({ where: { issueId } })
      if (labelIds.length > 0) {
        await txPrisma.issueLabel.createMany({
          data: labelIds.map((labelId) => ({ tenantId, issueId, labelId })),
        })
      }
    },
    updateIssue: async (issueId: string, params: UpdateIssueParams) => {
      const row = await txPrisma.issue.update({
        where: { id: issueId },
        data: { ...params, revision: { increment: 1 } },
        include: { project: { select: { key: true } } },
      })
      return row as unknown as IssueRow
    },
    recordIdentifierAlias: async (
      tenantId: string,
      issueId: string,
      identifier: string,
      createdAt: bigint
    ) => {
      await txPrisma.issueIdentifierAlias.createMany({
        data: [
          {
            id: generateId('issueIdentifierAlias'),
            tenantId,
            issueId,
            identifier,
            createdAt,
          },
        ],
        skipDuplicates: true,
      })
    },
    syncProjectIssueNumber: async (tenantId: string, projectId: string) => {
      await txPrisma.$queryRaw`
        WITH locked_project AS (
          SELECT id, key, next_issue_number
          FROM projects_projects
          WHERE id = ${projectId} AND tenant_id = ${tenantId}
          FOR UPDATE
        ),
        target_next AS (
          SELECT
            lp.id,
            lp.key,
            GREATEST(
              1,
              lp.next_issue_number,
              COALESCE(
                (SELECT MAX(number) + 1
                 FROM projects_issues
                 WHERE tenant_id = ${tenantId} AND project_id = ${projectId}),
                1
              ),
              COALESCE(
                (SELECT MAX(
                   CASE
                     WHEN substring(identifier FROM length(lp.key) + 2) ~ '^[0-9]{1,9}$'
                     THEN substring(identifier FROM length(lp.key) + 2)::int
                   END
                 ) + 1
                 FROM projects_issues
                 WHERE tenant_id = ${tenantId}
                   AND left(identifier, length(lp.key) + 1) = lp.key || '-'),
                1
              ),
              COALESCE(
                (SELECT MAX(
                   CASE
                     WHEN substring(identifier FROM length(lp.key) + 2) ~ '^[0-9]{1,9}$'
                     THEN substring(identifier FROM length(lp.key) + 2)::int
                   END
                 ) + 1
                 FROM projects_issue_identifier_aliases
                 WHERE tenant_id = ${tenantId}
                   AND left(identifier, length(lp.key) + 1) = lp.key || '-'),
                1
              )
            )::int AS next_number
          FROM locked_project lp
        ),
        synced_sequence AS (
          INSERT INTO projects_issue_sequences (tenant_id, prefix, next_number)
          SELECT ${tenantId}, key, next_number
          FROM target_next
          ON CONFLICT (tenant_id, prefix) DO UPDATE
          SET next_number = GREATEST(projects_issue_sequences.next_number, EXCLUDED.next_number)
          RETURNING next_number
        ),
        synced_project AS (
          UPDATE projects_projects
          SET next_issue_number = GREATEST(
            next_issue_number,
            COALESCE((SELECT next_number FROM synced_sequence), (SELECT next_number FROM target_next))
          )
          WHERE id = (SELECT id FROM locked_project)
        )
        SELECT 1
      `
    },
    teamIsActiveOnProject: async (projectId: string, teamId: string) => {
      await txPrisma.$queryRaw`SELECT id FROM projects_projects WHERE id = ${projectId} FOR UPDATE`
      const project = await txPrisma.project.findUnique({
        where: { id: projectId },
        select: { tenantId: true },
      })
      if (!project) return false
      await txPrisma.$queryRaw`SELECT id FROM projects_teams WHERE tenant_id = ${project.tenantId} AND id = ${teamId} FOR UPDATE`
      const [team, association] = await Promise.all([
        txPrisma.team.findFirst({
          where: {
            tenantId: project.tenantId,
            id: teamId,
            status: 'active',
            accessMode: 'open',
            parentTeamId: null,
          },
          select: { id: true },
        }),
        txPrisma.projectTeam.findUnique({
          where: { projectId_teamId: { projectId, teamId } },
          select: { id: true },
        }),
      ])
      return Boolean(team && association)
    },
  }
  return txRepo
}

export async function transaction<T>(
  callback: (tx: TransactionRepo) => Promise<T>
): Promise<T> {
  return prisma.$transaction((tx) => callback(createIssueTransaction(tx)), {
    maxWait: 2_000,
    timeout: 30_000,
  })
}

export async function setIssueVisibility(
  tenantId: string,
  id: string,
  clientVisible: boolean,
  updatedAt: bigint,
  actor: Pick<CreateEventParams, 'actorType' | 'actorId' | 'actorUserId'>
): Promise<IssueRow | null> {
  return prisma.$transaction(async (tx) => {
    const repo = createIssueTransaction(tx)
    const issue = await repo.retrieveIssueForUpdate(tenantId, id)
    if (!issue || issue.deletedAt !== null) return null
    if (issue.clientVisible === clientVisible) return issue
    const row = await repo.updateIssue(id, { clientVisible, updatedAt })
    await repo.createEvent({
      id: generateId('issueEvent'),
      tenantId,
      issueId: id,
      ...actor,
      type: 'visibility-changed',
      fromValue: String(issue.clientVisible),
      toValue: String(clientVisible),
      createdAt: updatedAt,
    })
    return row
  })
}

export async function listVisibleIssues(
  tenantId: string,
  projectId: string,
  options: { limit: number; startingAfter?: string }
): Promise<IssueRow[]> {
  const rows = await prisma.issue.findMany({
    where: {
      tenantId,
      projectId,
      clientVisible: true,
      deletedAt: null,
      archivedAt: null,
    },
    cursor: options.startingAfter ? { id: options.startingAfter } : undefined,
    skip: options.startingAfter ? 1 : 0,
    take: options.limit + 1,
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
  })
  return rows as IssueRow[]
}
import type { Prisma } from '../../db/generated/prisma/client.js'

type AllocationScope = {
  projectId?: string
  teamId?: string
}

/**
 * Atomically allocates the next unused Issue number for `prefix`, keeping
 * `projects_projects.next_issue_number` (and `projects_teams.next_issue_number`
 * when Team-scoped) in step with the allocated counter. Never reuses numbers
 * across moves, deletes, aliases, or bulk imports.
 *
 * Lock order matches `teamIsActiveOnProject`:
 * `projects_projects` -> `projects_teams` -> `projects_issue_sequences`.
 */
async function allocatePrefix(
  tx: IssueTransactionClient,
  tenantId: string,
  prefix: string,
  scope: AllocationScope = {}
): Promise<{ key: string; number: number } | null> {
  const { projectId, teamId } = scope
  if (projectId && teamId) {
    const rows = await tx.$queryRaw<Array<{ number: number }>>`
      WITH locked_project AS (
        SELECT id, next_issue_number
        FROM projects_projects
        WHERE id = ${projectId} AND tenant_id = ${tenantId}
        FOR UPDATE
      ),
      locked_team AS (
        SELECT id, next_issue_number
        FROM projects_teams
        WHERE id = ${teamId}
          AND tenant_id = ${tenantId}
          AND EXISTS (SELECT 1 FROM locked_project)
        FOR UPDATE
      ),
      floor_val AS (
        SELECT GREATEST(
          1,
          lp.next_issue_number,
          lt.next_issue_number,
          COALESCE(
            (SELECT MAX(number) + 1
             FROM projects_issues
             WHERE tenant_id = ${tenantId} AND project_id = ${projectId}),
            1
          ),
          COALESCE(
            (SELECT MAX(number) + 1
             FROM projects_issues
             WHERE tenant_id = ${tenantId} AND team_id = ${teamId}),
            1
          ),
          COALESCE(
            (SELECT MAX(
               CASE
                 WHEN substring(identifier FROM length(${prefix}) + 2) ~ '^[0-9]{1,9}$'
                 THEN substring(identifier FROM length(${prefix}) + 2)::int
               END
             ) + 1
             FROM projects_issues
             WHERE tenant_id = ${tenantId}
               AND left(identifier, length(${prefix}) + 1) = ${prefix} || '-'),
            1
          ),
          COALESCE(
            (SELECT MAX(
               CASE
                 WHEN substring(identifier FROM length(${prefix}) + 2) ~ '^[0-9]{1,9}$'
                 THEN substring(identifier FROM length(${prefix}) + 2)::int
               END
             ) + 1
             FROM projects_issue_identifier_aliases
             WHERE tenant_id = ${tenantId}
               AND left(identifier, length(${prefix}) + 1) = ${prefix} || '-'),
            1
          )
        )::int AS min_next
        FROM locked_project lp
        CROSS JOIN locked_team lt
      ),
      allocated AS (
        INSERT INTO projects_issue_sequences (tenant_id, prefix, next_number)
        SELECT ${tenantId}, ${prefix}, floor_val.min_next + 1
        FROM floor_val
        ON CONFLICT (tenant_id, prefix) DO UPDATE
        SET next_number = GREATEST(projects_issue_sequences.next_number, EXCLUDED.next_number - 1) + 1
        RETURNING next_number - 1 AS number, next_number
      ),
      synced_project AS (
        UPDATE projects_projects
        SET next_issue_number = GREATEST(next_issue_number, (SELECT next_number FROM allocated))
        WHERE id = (SELECT id FROM locked_project)
          AND EXISTS (SELECT 1 FROM allocated)
      ),
      synced_team AS (
        UPDATE projects_teams
        SET next_issue_number = GREATEST(next_issue_number, (SELECT next_number FROM allocated))
        WHERE id = (SELECT id FROM locked_team)
          AND EXISTS (SELECT 1 FROM allocated)
      )
      SELECT number FROM allocated
    `
    const number = rows[0]?.number
    return number === undefined ? null : { key: prefix, number }
  }
  if (projectId) {
    const rows = await tx.$queryRaw<Array<{ number: number }>>`
      WITH locked_project AS (
        SELECT id, next_issue_number
        FROM projects_projects
        WHERE id = ${projectId} AND tenant_id = ${tenantId}
        FOR UPDATE
      ),
      floor_val AS (
        SELECT GREATEST(
          1,
          lp.next_issue_number,
          COALESCE(
            (SELECT MAX(number) + 1
             FROM projects_issues
             WHERE tenant_id = ${tenantId} AND project_id = ${projectId}),
            1
          ),
          COALESCE(
            (SELECT MAX(
               CASE
                 WHEN substring(identifier FROM length(${prefix}) + 2) ~ '^[0-9]{1,9}$'
                 THEN substring(identifier FROM length(${prefix}) + 2)::int
               END
             ) + 1
             FROM projects_issues
             WHERE tenant_id = ${tenantId}
               AND left(identifier, length(${prefix}) + 1) = ${prefix} || '-'),
            1
          ),
          COALESCE(
            (SELECT MAX(
               CASE
                 WHEN substring(identifier FROM length(${prefix}) + 2) ~ '^[0-9]{1,9}$'
                 THEN substring(identifier FROM length(${prefix}) + 2)::int
               END
             ) + 1
             FROM projects_issue_identifier_aliases
             WHERE tenant_id = ${tenantId}
               AND left(identifier, length(${prefix}) + 1) = ${prefix} || '-'),
            1
          )
        )::int AS min_next
        FROM locked_project lp
      ),
      allocated AS (
        INSERT INTO projects_issue_sequences (tenant_id, prefix, next_number)
        SELECT ${tenantId}, ${prefix}, floor_val.min_next + 1
        FROM floor_val
        ON CONFLICT (tenant_id, prefix) DO UPDATE
        SET next_number = GREATEST(projects_issue_sequences.next_number, EXCLUDED.next_number - 1) + 1
        RETURNING next_number - 1 AS number, next_number
      ),
      synced_project AS (
        UPDATE projects_projects
        SET next_issue_number = GREATEST(next_issue_number, (SELECT next_number FROM allocated))
        WHERE id = (SELECT id FROM locked_project)
          AND EXISTS (SELECT 1 FROM allocated)
      )
      SELECT number FROM allocated
    `
    const number = rows[0]?.number
    return number === undefined ? null : { key: prefix, number }
  }
  if (teamId) {
    const rows = await tx.$queryRaw<Array<{ number: number }>>`
      WITH locked_team AS (
        SELECT id, next_issue_number
        FROM projects_teams
        WHERE id = ${teamId} AND tenant_id = ${tenantId}
        FOR UPDATE
      ),
      floor_val AS (
        SELECT GREATEST(
          1,
          lt.next_issue_number,
          COALESCE(
            (SELECT MAX(number) + 1
             FROM projects_issues
             WHERE tenant_id = ${tenantId} AND team_id = ${teamId}),
            1
          ),
          COALESCE(
            (SELECT MAX(
               CASE
                 WHEN substring(identifier FROM length(${prefix}) + 2) ~ '^[0-9]{1,9}$'
                 THEN substring(identifier FROM length(${prefix}) + 2)::int
               END
             ) + 1
             FROM projects_issues
             WHERE tenant_id = ${tenantId}
               AND left(identifier, length(${prefix}) + 1) = ${prefix} || '-'),
            1
          ),
          COALESCE(
            (SELECT MAX(
               CASE
                 WHEN substring(identifier FROM length(${prefix}) + 2) ~ '^[0-9]{1,9}$'
                 THEN substring(identifier FROM length(${prefix}) + 2)::int
               END
             ) + 1
             FROM projects_issue_identifier_aliases
             WHERE tenant_id = ${tenantId}
               AND left(identifier, length(${prefix}) + 1) = ${prefix} || '-'),
            1
          )
        )::int AS min_next
        FROM locked_team lt
      ),
      allocated AS (
        INSERT INTO projects_issue_sequences (tenant_id, prefix, next_number)
        SELECT ${tenantId}, ${prefix}, floor_val.min_next + 1
        FROM floor_val
        ON CONFLICT (tenant_id, prefix) DO UPDATE
        SET next_number = GREATEST(projects_issue_sequences.next_number, EXCLUDED.next_number - 1) + 1
        RETURNING next_number - 1 AS number, next_number
      ),
      synced_team AS (
        UPDATE projects_teams
        SET next_issue_number = GREATEST(next_issue_number, (SELECT next_number FROM allocated))
        WHERE id = (SELECT id FROM locked_team)
          AND EXISTS (SELECT 1 FROM allocated)
      )
      SELECT number FROM allocated
    `
    const number = rows[0]?.number
    return number === undefined ? null : { key: prefix, number }
  }
  const rows = await tx.$queryRaw<Array<{ number: number }>>`
    WITH floor_val AS (
      SELECT GREATEST(
        1,
        COALESCE(
          (SELECT MAX(
             CASE
               WHEN substring(identifier FROM length(${prefix}) + 2) ~ '^[0-9]{1,9}$'
               THEN substring(identifier FROM length(${prefix}) + 2)::int
             END
           ) + 1
           FROM projects_issues
           WHERE tenant_id = ${tenantId}
             AND left(identifier, length(${prefix}) + 1) = ${prefix} || '-'),
          1
        ),
        COALESCE(
          (SELECT MAX(
             CASE
               WHEN substring(identifier FROM length(${prefix}) + 2) ~ '^[0-9]{1,9}$'
               THEN substring(identifier FROM length(${prefix}) + 2)::int
             END
           ) + 1
           FROM projects_issue_identifier_aliases
           WHERE tenant_id = ${tenantId}
             AND left(identifier, length(${prefix}) + 1) = ${prefix} || '-'),
          1
        )
      )::int AS min_next
    ),
    allocated AS (
      INSERT INTO projects_issue_sequences (tenant_id, prefix, next_number)
      SELECT ${tenantId}, ${prefix}, floor_val.min_next + 1
      FROM floor_val
      ON CONFLICT (tenant_id, prefix) DO UPDATE
      SET next_number = GREATEST(projects_issue_sequences.next_number, EXCLUDED.next_number - 1) + 1
      RETURNING next_number - 1 AS number
    )
    SELECT number FROM allocated
  `
  const number = rows[0]?.number
  return number === undefined ? null : { key: prefix, number }
}

/** Import repair only: enriches missing type references without changing Issue semantics. */
export async function backfillIssueTypeReferences(
  tx: Prisma.TransactionClient,
  tenantId: string
) {
  const task = await tx.workItemType.findFirst({
    where: { tenantId, key: 'task', archivedAt: null },
    select: { id: true },
  })
  if (task)
    await tx.issue.updateMany({
      where: { tenantId, typeKey: 'task', workItemTypeId: null },
      data: { workItemTypeId: task.id, revision: { increment: 1 } },
    })
}

/** The project's configured branch format, or the default when none is configured. */
export async function getBranchFormat(projectId: string): Promise<string> {
  const config = await prisma.gitHubProjectConfig.findFirst({
    where: { projectId },
    select: { branchFormat: true },
  })
  return config?.branchFormat ?? DEFAULT_BRANCH_FORMAT
}

/** Detach every Issue from a Release that is being deleted. */
export async function clearIssueRelease(
  tx: IssueTransactionClient,
  input: { tenantId: string; projectId: string; releaseId: string; now: bigint }
): Promise<void> {
  await tx.issue.updateMany({
    where: {
      tenantId: input.tenantId,
      projectId: input.projectId,
      releaseId: input.releaseId,
    },
    data: { releaseId: null, updatedAt: input.now },
  })
  await tx.issue.updateMany({
    where: {
      tenantId: input.tenantId,
      introducedInReleaseId: input.releaseId,
    },
    data: { introducedInReleaseId: null, updatedAt: input.now },
  })
}

/** Restore imported source history (timestamps, creator) on a just-created Issue. */
export async function restoreImportedHistory(
  tx: IssueTransactionClient,
  issueId: string,
  data: Prisma.IssueUncheckedUpdateInput
): Promise<void> {
  await tx.issue.update({ where: { id: issueId }, data })
}

/** Re-point a Team's Issues from one workflow state to another. */
export async function reassignWorkflowState(
  tx: IssueTransactionClient,
  input: {
    tenantId: string
    teamId: string
    fromStateId: string
    toStateId: string
  }
): Promise<void> {
  await tx.issue.updateMany({
    where: {
      tenantId: input.tenantId,
      teamId: input.teamId,
      workflowStateId: input.fromStateId,
    },
    data: { workflowStateId: input.toStateId },
  })
}

/** Move one Issue to a workflow state with the given derived field updates. */
export async function applyWorkflowStateMove(
  tx: IssueTransactionClient,
  issueId: string,
  data: Prisma.IssueUncheckedUpdateInput
): Promise<void> {
  await tx.issue.update({ where: { id: issueId }, data })
}

/** Tenant-scoped read for integrations that reconcile external state. */
export function retrieveForIntegration(tenantId: string, id: string) {
  return prisma.issue.findFirst({
    where: { tenantId, id },
    include: { workflowState: true },
  })
}

/** Tenant-scoped update for integrations; bumps the revision. */
export function updateForIntegration(
  tenantId: string,
  id: string,
  params: UpdateIssueParams
) {
  if (typeof params.goalId === 'string') {
    const goalId = params.goalId
    return prisma.$transaction(async (tx) => {
      const liveGoal = await lockLiveGoal(tx, tenantId, goalId, {
        projectId: params.projectId,
      })
      if (!liveGoal) throw new Error('The goal could not be found.')
      const repo = createIssueTransaction(tx)
      const issue = await repo.retrieveIssueForUpdate(tenantId, id)
      if (!issue || issue.deletedAt !== null)
        throw new Error('The issue could not be found.')
      const effectiveProjectId =
        params.projectId === undefined ? issue.projectId : params.projectId
      if (liveGoal.projectId !== effectiveProjectId)
        throw new Error('The goal could not be found.')
      return tx.issue.update({
        where: { tenantId_id: { tenantId, id } },
        data: { ...params, revision: { increment: 1 } },
      })
    })
  }
  return prisma.issue.update({
    where: { tenantId_id: { tenantId, id } },
    data: { ...params, revision: { increment: 1 } },
  })
}

export function createIntegrationEvent(params: {
  tenantId: string
  issueId: string
  actorId: string
  type: string
  fromValue?: string | null
  toValue?: string | null
  metadata?: Prisma.InputJsonValue
  createdAt: bigint
}) {
  return prisma.issueEvent.create({
    data: {
      id: generateId('issueEvent'),
      tenantId: params.tenantId,
      issueId: params.issueId,
      actorType: 'integration',
      actorId: params.actorId,
      type: params.type,
      fromValue: params.fromValue ?? null,
      toValue: params.toValue ?? null,
      ...(params.metadata ? { metadata: params.metadata } : {}),
      createdAt: params.createdAt,
    },
  })
}

/** The connect is keyed by (tenantId, id), so a foreign Issue cannot be labelled. */
export function attachLabelForTenant(
  tenantId: string,
  issueId: string,
  labelId: string
) {
  return prisma.issueLabel.create({
    data: {
      tenant: { connect: { id: tenantId } },
      issue: { connect: { tenantId_id: { tenantId, id: issueId } } },
      label: { connect: { id: labelId } },
    },
  })
}

/** Removes the replaced group siblings and attaches the label in one transaction. */
export function replaceLabelsForTenant(
  tenantId: string,
  issueId: string,
  removeLabelIds: string[],
  labelId: string
) {
  return prisma.$transaction(async (tx) => {
    if (removeLabelIds.length > 0)
      await tx.issueLabel.deleteMany({
        where: {
          issueId,
          labelId: { in: removeLabelIds },
          issue: { tenantId },
        },
      })
    return tx.issueLabel.create({
      data: {
        tenant: { connect: { id: tenantId } },
        issue: { connect: { tenantId_id: { tenantId, id: issueId } } },
        label: { connect: { id: labelId } },
      },
    })
  })
}

export function detachLabelForTenant(
  tenantId: string,
  issueId: string,
  labelId: string
) {
  return prisma.issueLabel.deleteMany({
    where: { issueId, labelId, issue: { tenantId } },
  })
}

export function listLabelsForTenant(tenantId: string, issueId: string) {
  return prisma.issueLabel.findMany({
    where: { issueId, issue: { tenantId } },
    include: { label: true },
  })
}

export function listEventsSince(
  tenantId: string,
  issueId: string,
  since: bigint
) {
  return prisma.issueEvent.findMany({
    where: {
      tenantId,
      issueId,
      // Inclusive: an edit in the same second as the last sync is still unsynced.
      createdAt: { gte: since },
      // Integration-authored events are inbound applies, not internal edits.
      actorType: { not: 'integration' },
    },
    orderBy: { createdAt: 'desc' },
  })
}

/** Drop losing labels from an Issue for label-group keep-latest resolution. */
export async function removeLabelsForGroupKeepLatest(
  tx: IssueTransactionClient,
  input: {
    tenantId: string
    issueId: string
    labelIds: string[]
    createdAt: bigint
  }
): Promise<void> {
  await tx.issueLabel.deleteMany({
    where: { issueId: input.issueId, labelId: { in: input.labelIds } },
  })
  await tx.issueEvent.createMany({
    data: input.labelIds.map((id) => ({
      id: generateId('issueEvent'),
      tenantId: input.tenantId,
      issueId: input.issueId,
      actorType: 'system',
      type: 'unlabeled',
      fromValue: id,
      toValue: null,
      metadata: { reason: 'label-group-keep-latest' },
      createdAt: input.createdAt,
    })),
  })
}

/** Temporarily clear releaseId on moving Issues before updating projects_releases. */
export async function clearProjectIssueReleasesInTx(
  tx: IssueTransactionClient,
  tenantId: string,
  issueIds: readonly string[]
): Promise<void> {
  if (issueIds.length === 0) return
  await tx.issue.updateMany({
    where: { tenantId, id: { in: [...issueIds] } },
    data: { releaseId: null },
  })
}

/**
 * Move an Issue to a target Project with a fresh monotonic identifier, preserving
 * both old and new identifiers as aliases and recording the identifier-changed event.
 */
export async function rekeyMovedProjectIssueInTx(
  tx: IssueTransactionClient,
  input: {
    tenantId: string
    issueId: string
    fromIdentifier: string
    toProjectId: string
    toNumber: number
    toIdentifier: string
    releaseId?: string
    actorId: string
    now: bigint
  }
): Promise<void> {
  // Insert old identifier alias BEFORE updating projects_issues to satisfy
  // the PostgreSQL projects_issue_identity_immutable() trigger.
  await tx.issueIdentifierAlias.createMany({
    data: [
      {
        id: generateId('issueIdentifierAlias'),
        tenantId: input.tenantId,
        issueId: input.issueId,
        identifier: input.fromIdentifier,
        createdAt: input.now,
      },
    ],
    skipDuplicates: true,
  })
  await tx.issue.update({
    where: { id: input.issueId },
    data: {
      projectId: input.toProjectId,
      number: input.toNumber,
      identifier: input.toIdentifier,
      ...(input.releaseId ? { releaseId: input.releaseId } : {}),
      updatedAt: input.now,
    },
  })
  await tx.issueIdentifierAlias.createMany({
    data: [
      {
        id: generateId('issueIdentifierAlias'),
        tenantId: input.tenantId,
        issueId: input.issueId,
        identifier: input.toIdentifier,
        createdAt: input.now,
      },
    ],
    skipDuplicates: true,
  })
  await tx.issueEvent.create({
    data: {
      id: generateId('issueEvent'),
      tenantId: input.tenantId,
      issueId: input.issueId,
      actorType: 'system',
      actorId: input.actorId,
      type: 'identifier-changed',
      fromValue: input.fromIdentifier,
      toValue: input.toIdentifier,
      createdAt: input.now,
    },
  })
}

export async function findExecutionRunContext(
  organizationId: string,
  executionId: string,
  tx?: IssueTransactionClient
): Promise<{ runId: string; createdByUserId: string | null } | null> {
  const client = tx ?? prisma
  const execution = await client.execution.findFirst({
    where: { id: executionId, tenant: { organizationId } },
    select: {
      runId: true,
      run: { select: { createdByUserId: true } },
    },
  })
  if (!execution) return null
  return {
    runId: execution.runId,
    createdByUserId: execution.run.createdByUserId ?? null,
  }
}

/** Sessions still running on an Issue, their own or their Run's, oldest first. */
export async function listRunningSessions(tenantId: string, issueId: string) {
  return prisma.execution.findMany({
    where: {
      tenantId,
      OR: [
        { assignedIssueId: issueId },
        { assignedIssueId: null, run: { issueId } },
      ],
      status: 'running',
      finishedAt: null,
      sessionOutcome: null,
    },
    select: { id: true, runId: true, role: true, sessionTitle: true },
    orderBy: { createdAt: 'asc' },
    take: 50,
  })
}

export async function isAutoAssignAgentWorkEnabled(
  organizationId: string,
  projectId: string | null
): Promise<boolean> {
  const resolved = await resolveForProject(
    organizationId,
    projectId ?? undefined,
    [AUTO_ASSIGN_AGENT_WORK_SETTING_KEY],
    [AUTO_ASSIGN_AGENT_WORK_PREFERENCE]
  )
  // Unknown is not on: an organization may have turned this off.
  return resolved.error === null && resolved.data[0]?.value !== false
}

/** Adopt the supplied Goal only when this tenant's Issue does not have one. */
export async function setIssueGoalIfMissing(
  tx: IssueTransactionClient,
  input: { tenantId: string; issueId: string; goalId: string }
): Promise<void> {
  await tx.issue.updateMany({
    where: { tenantId: input.tenantId, id: input.issueId, goalId: null },
    data: { goalId: input.goalId },
  })
}

/** Persist the activity from an early claim release in the caller's transaction. */
export async function recordEarlyClaimRelease(
  tx: IssueTransactionClient,
  input: {
    tenantId: string
    issueId: string
    actorUserId: string | null
    repository: string
    branch: string | null
    paths: readonly string[]
    timestamp: bigint
  }
): Promise<void> {
  await tx.issueEvent.create({
    data: {
      id: generateId('issueEvent'),
      tenantId: input.tenantId,
      issueId: input.issueId,
      actorType: input.actorUserId ? 'user' : 'system',
      actorId: input.actorUserId,
      actorUserId: input.actorUserId,
      type: 'claim_released_early',
      toValue: input.repository,
      metadata: { branch: input.branch, paths: input.paths.slice(0, 20) },
      createdAt: input.timestamp,
    },
  })
}
