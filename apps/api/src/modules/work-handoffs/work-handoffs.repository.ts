import {
  canonicalExternalPullRequest,
  EXTERNAL_WORK_SOURCE_PREFIX,
  type WorkHandoffStatus,
} from '@876/projects/contracts'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { exceptHandoffSessions } from '../delivery/handoff-runtime.js'

/** Items that still hold their Brief; the partial unique index uses the same list. */
export const OPEN_ITEM_STATUSES = ['waiting', 'working', 'blocked']

/** Starts the `sourceRef` of every report an agent sends over its key. */
export const HANDOFF_REPORT_SOURCE_PREFIX = 'work-handoff:'

const issueSelect = {
  id: true,
  identifier: true,
  deletedAt: true,
  completedAt: true,
  canceledAt: true,
  workflowState: { select: { category: true } },
} satisfies Prisma.IssueSelect

type HandoffIssue = Prisma.IssueGetPayload<{ select: typeof issueSelect }>

// Links carry no position of their own: the order they were added is the order
// plans show them in, and the Issue number settles a tie.
const phaseIssues = {
  where: { issue: { deletedAt: null } },
  orderBy: [{ createdAt: 'asc' }, { issue: { number: 'asc' } }],
} satisfies Prisma.PlanPhase$issuesArgs

const handoffInclude = {
  project: { select: { key: true } },
  items: {
    orderBy: { position: 'asc' },
    include: {
      brief: {
        select: {
          key: true,
          title: true,
          phase: {
            select: {
              issues: {
                ...phaseIssues,
                select: { issue: { select: issueSelect } },
              },
            },
          },
          run: { select: { issue: { select: issueSelect } } },
        },
      },
      issue: { select: issueSelect },
      execution: {
        select: {
          reports: {
            where: {
              status: 'final',
              sourceRef: { startsWith: HANDOFF_REPORT_SOURCE_PREFIX },
            },
            select: { id: true },
            take: 1,
          },
        },
      },
    },
  },
} satisfies Prisma.WorkHandoffInclude

export type WorkHandoffRow = Prisma.WorkHandoffGetPayload<{
  include: typeof handoffInclude
}>

export type WorkHandoffItemRow = WorkHandoffRow['items'][number]

/**
 * The Issues an item stands for now: those of its Brief's phase, else the Run's.
 * The Issue copied onto the item at creation is only the last resort.
 */
export function itemIssues(item: WorkHandoffItemRow): HandoffIssue[] {
  const linked = item.brief.phase?.issues.map(({ issue }) => issue) ?? []
  if (linked.length) return linked
  const own = item.brief.run?.issue ?? item.issue
  return own && own.deletedAt === null ? [own] : []
}

function issueCategory(issue: HandoffIssue): 'done' | 'canceled' | 'open' {
  const category = issue.workflowState?.category
  if (category ? category === 'completed' : issue.completedAt !== null)
    return 'done'
  if (category ? category === 'canceled' : issue.canceledAt !== null)
    return 'canceled'
  return 'open'
}

/** A canceled Issue asks for nothing more, so the others decide. */
export function issuesDone(issues: HandoffIssue[]): boolean {
  const categories = issues.map(issueCategory)
  return categories.includes('done') && !categories.includes('open')
}

export function issuesCanceled(issues: HandoffIssue[]): boolean {
  return (
    issues.length > 0 &&
    issues.every((issue) => issueCategory(issue) === 'canceled')
  )
}

const briefSelect = {
  id: true,
  key: true,
  title: true,
  status: true,
  closedAt: true,
  runId: true,
  run: {
    select: {
      projectId: true,
      issueId: true,
      plan: { select: { id: true, title: true } },
    },
  },
  phase: {
    select: {
      projectId: true,
      plan: { select: { id: true, title: true } },
      issues: { ...phaseIssues, select: { issueId: true } },
    },
  },
} satisfies Prisma.BriefSelect

export type HandoffBriefRow = Prisma.BriefGetPayload<{
  select: typeof briefSelect
}>

export function withTransaction<T>(
  operation: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  return prisma.$transaction(operation, { maxWait: 10_000, timeout: 30_000 })
}

export function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  )
}

export function listBriefs(
  tx: Prisma.TransactionClient,
  tenantId: string,
  briefIds: string[]
): Promise<HandoffBriefRow[]> {
  return tx.brief.findMany({
    where: { tenantId, id: { in: briefIds } },
    select: briefSelect,
  })
}

/** The project of the first Brief, for the route guard. */
export async function findBriefProjectId(
  tenantId: string,
  briefId: string
): Promise<string | null> {
  const brief = await prisma.brief.findFirst({
    where: { tenantId, id: briefId },
    select: {
      run: { select: { projectId: true } },
      phase: { select: { projectId: true } },
    },
  })
  return brief?.run?.projectId ?? brief?.phase?.projectId ?? null
}

/** The project of a handoff, for route guards. */
export async function findHandoffProjectId(
  tenantId: string,
  handoffId: string
): Promise<string | null> {
  const row = await prisma.workHandoff.findFirst({
    where: { tenantId, id: handoffId },
    select: { projectId: true },
  })
  return row?.projectId ?? null
}

export async function executionExists(
  tx: Prisma.TransactionClient,
  tenantId: string,
  executionId: string
): Promise<boolean> {
  const row = await tx.execution.findFirst({
    where: { tenantId, id: executionId },
    select: { id: true },
  })
  return row !== null
}

/** An open item that already holds one of these Briefs, with the agent that has it. */
export function findOpenItem(
  tenantId: string,
  briefIds: string[],
  tx: Prisma.TransactionClient = prisma
) {
  return tx.workHandoffItem.findFirst({
    where: {
      tenantId,
      briefId: { in: briefIds },
      status: { in: OPEN_ITEM_STATUSES },
    },
    orderBy: [{ createdAt: 'asc' }, { position: 'asc' }],
    select: {
      brief: { select: { key: true } },
      handoff: { select: { harnessKey: true } },
    },
  })
}

export function createHandoff(
  tx: Prisma.TransactionClient,
  handoff: Omit<Prisma.WorkHandoffUncheckedCreateInput, 'items'>,
  items: Prisma.WorkHandoffItemCreateManyHandoffInput[]
): Promise<WorkHandoffRow> {
  return tx.workHandoff.create({
    data: {
      ...handoff,
      items: { createMany: { data: items } },
    },
    include: handoffInclude,
  })
}

export function retrieveHandoff(
  tenantId: string,
  handoffId: string,
  tx: Prisma.TransactionClient = prisma
): Promise<WorkHandoffRow | null> {
  return tx.workHandoff.findFirst({
    where: { tenantId, id: handoffId },
    include: handoffInclude,
  })
}

export function listHandoffs(
  tenantId: string,
  query: {
    state: WorkHandoffStatus | 'all'
    projectId?: string
    /** Unix seconds: leaves out handoffs that closed before this. */
    closedAfter?: number
    limit: number
  },
  readableProjectIds?: ReadonlySet<string>
): Promise<WorkHandoffRow[]> {
  return prisma.workHandoff.findMany({
    where: {
      tenantId,
      ...(query.state === 'all' ? {} : { status: query.state }),
      AND: [
        query.projectId ? { projectId: query.projectId } : {},
        query.closedAfter === undefined
          ? {}
          : {
              OR: [
                { closedAt: null },
                { closedAt: { gte: BigInt(query.closedAfter) } },
              ],
            },
        readableProjectIds
          ? { projectId: { in: [...readableProjectIds] } }
          : {},
      ],
    },
    include: handoffInclude,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: query.limit + 1,
  })
}

/** Serializes every change of one handoff: requests, key changes and closing. */
export async function lockHandoff(
  tx: Prisma.TransactionClient,
  tenantId: string,
  handoffId: string
): Promise<WorkHandoffRow | null> {
  const locked = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT id FROM projects_work_handoffs
    WHERE tenant_id = ${tenantId} AND id = ${handoffId} FOR UPDATE
  `)
  return locked.length ? retrieveHandoff(tenantId, handoffId, tx) : null
}

export function updateHandoff(
  tx: Prisma.TransactionClient,
  tenantId: string,
  handoffId: string,
  data: Prisma.WorkHandoffUncheckedUpdateInput
): Promise<WorkHandoffRow> {
  return tx.workHandoff.update({
    where: { tenantId_id: { tenantId, id: handoffId } },
    data,
    include: handoffInclude,
  })
}

/**
 * Locks the sessions of these items: their Runs, then the sessions, in the
 * order every other writer uses. Always before the items themselves, because a
 * Run that closes changes its sessions first and their items after.
 */
export async function lockSessions(
  tx: Prisma.TransactionClient,
  tenantId: string,
  executionIds: string[]
): Promise<void> {
  if (!executionIds.length) return
  await tx.$queryRaw(Prisma.sql`
    SELECT id FROM projects_runs
    WHERE tenant_id = ${tenantId} AND id IN (
      SELECT run_id FROM projects_executions
      WHERE tenant_id = ${tenantId} AND id IN (${Prisma.join(executionIds)})
    )
    ORDER BY id FOR UPDATE
  `)
  await tx.$queryRaw(Prisma.sql`
    SELECT id FROM projects_executions
    WHERE tenant_id = ${tenantId} AND id IN (${Prisma.join(executionIds)})
    ORDER BY id FOR UPDATE
  `)
}

/** Releases the items an agent has not finished and returns their Executions. */
export async function releaseOpenItems(
  tx: Prisma.TransactionClient,
  tenantId: string,
  handoffId: string,
  timestamp: bigint
): Promise<string[]> {
  const released = await tx.workHandoffItem.updateManyAndReturn({
    where: { tenantId, handoffId, status: { in: OPEN_ITEM_STATUSES } },
    data: { status: 'released', updatedAt: timestamp },
    select: { executionId: true },
  })
  return released.flatMap(({ executionId }) => executionId ?? [])
}

/** One spelling for a pull request URL, so two of them compare. */
export function pullRequestKey(url: string): string {
  return (canonicalExternalPullRequest(url) ?? url).toLowerCase()
}

/** Which of these pull requests GitHub has said are merged, as keys. */
export async function mergedPullRequestKeys(
  tenantId: string,
  urls: string[],
  tx: Prisma.TransactionClient = prisma
): Promise<Set<string>> {
  if (!urls.length) return new Set()
  const wanted = [
    ...new Set(
      urls.flatMap((url) => [url, canonicalExternalPullRequest(url) ?? url])
    ),
  ]
  const where = {
    tenantId,
    state: 'merged',
    url: { in: wanted, mode: 'insensitive' as const },
  }
  const [pullRequests, links] = await Promise.all([
    tx.codePullRequest.findMany({ where, select: { url: true } }),
    tx.workItemDevelopmentLink.findMany({
      where: { ...where, kind: 'pull-request' },
      select: { url: true },
    }),
  ])
  return new Set(
    [...pullRequests, ...links].map(({ url }) => pullRequestKey(url))
  )
}

/**
 * Pull requests linked to a Brief through a session that joined it after the
 * item was handed over. An earlier attempt's merge says nothing about this one.
 */
export async function briefPullRequestUrls(
  tx: Prisma.TransactionClient,
  tenantId: string,
  item: { briefId: string; createdAt: bigint }
): Promise<string[]> {
  const sessions = await tx.execution.findMany({
    where: {
      tenantId,
      briefId: item.briefId,
      createdAt: { gte: item.createdAt },
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      sourceRef: true,
      developmentLinks: {
        where: { kind: 'pull-request' },
        select: { url: true },
      },
    },
  })
  return sessions.flatMap((session) => [
    ...session.developmentLinks.map(({ url }) => url),
    ...(session.sourceRef?.startsWith(EXTERNAL_WORK_SOURCE_PREFIX)
      ? [session.sourceRef.slice(EXTERNAL_WORK_SOURCE_PREFIX.length)]
      : []),
  ])
}

/**
 * Whether an 876 worker took over an item's Brief. The handoff's own sessions,
 * its creator, orchestrators and outside work records are not one. `joinedId`
 * is a session joining the Brief now, however old it is.
 */
export async function otherWorkerStarted(
  tx: Prisma.TransactionClient,
  tenantId: string,
  handoff: { harnessKey: string; createdByExecutionId: string | null },
  item: { briefId: string; createdAt: bigint },
  joinedId?: string
): Promise<boolean> {
  const worker = await tx.execution.findFirst({
    where: {
      tenantId,
      briefId: item.briefId,
      role: { not: 'orchestrator' },
      ...exceptHandoffSessions,
      ...(handoff.createdByExecutionId
        ? { id: { not: handoff.createdByExecutionId } }
        : {}),
      AND: [
        {
          OR: [
            ...(joinedId ? [{ id: joinedId }] : []),
            { createdAt: { gte: item.createdAt } },
            { startedAt: { gte: item.createdAt } },
          ],
        },
        {
          OR: [
            { sourceRef: null },
            {
              NOT: { sourceRef: { startsWith: EXTERNAL_WORK_SOURCE_PREFIX } },
            },
          ],
        },
        {
          OR: [
            { harnessKey: null },
            { harnessKey: { not: handoff.harnessKey } },
          ],
        },
        // A session that ended without ever starting took nothing over.
        { OR: [{ startedAt: { not: null } }, { finishedAt: null }] },
      ],
    },
    select: { id: true },
  })
  return worker !== null
}

/** What changed; without any of these, every open handoff is looked at. */
export type HandoffSignal = {
  tenantId?: string
  issueIds?: string[]
  briefId?: string
  pullRequestUrl?: string
}

const closedIssue = {
  OR: [
    { completedAt: { not: null } },
    { canceledAt: { not: null } },
    { workflowState: { category: { in: ['completed', 'canceled'] } } },
  ],
} satisfies Prisma.IssueWhereInput

/**
 * Handoffs that may have something to settle, so that a look at all of them
 * skips the ones only waiting. Every way an item can move is listed here.
 */
const mayHaveChanged: Prisma.WorkHandoffWhereInput = {
  OR: [
    { items: { none: { status: { in: OPEN_ITEM_STATUSES } } } },
    {
      items: {
        some: {
          status: { in: OPEN_ITEM_STATUSES },
          OR: [
            { pullRequestUrl: { not: null } },
            { issue: closedIssue },
            { brief: { phase: { issues: { some: { issue: closedIssue } } } } },
            { brief: { run: { issue: closedIssue } } },
            { brief: { executions: { some: exceptHandoffSessions } } },
          ],
        },
      },
    },
  ],
}

/** Open handoffs a change can concern, in id order, after `after`. */
export function listSettleableHandoffs(
  signal: HandoffSignal,
  after: string | null,
  limit: number
) {
  const { tenantId, issueIds, briefId, pullRequestUrl } = signal
  const url = pullRequestUrl
    ? {
        in: [pullRequestUrl, pullRequestKey(pullRequestUrl)],
        mode: 'insensitive' as const,
      }
    : null
  const concerns: Prisma.WorkHandoffItemWhereInput[] = [
    ...(issueIds
      ? [
          { issueId: { in: issueIds } },
          {
            brief: {
              phase: { issues: { some: { issueId: { in: issueIds } } } },
            },
          },
          { brief: { run: { issueId: { in: issueIds } } } },
        ]
      : []),
    ...(briefId ? [{ briefId }] : []),
    ...(url
      ? [
          { pullRequestUrl: url },
          {
            brief: {
              executions: { some: { developmentLinks: { some: { url } } } },
            },
          },
          {
            brief: {
              executions: {
                some: {
                  sourceRef: {
                    equals: `${EXTERNAL_WORK_SOURCE_PREFIX}${pullRequestKey(pullRequestUrl!)}`,
                    mode: 'insensitive' as const,
                  },
                },
              },
            },
          },
        ]
      : []),
  ]
  return prisma.workHandoff.findMany({
    where: {
      status: 'open',
      ...(tenantId ? { tenantId } : {}),
      ...(after ? { id: { gt: after } } : {}),
      ...(concerns.length
        ? {
            items: {
              some: { status: { in: OPEN_ITEM_STATUSES }, OR: concerns },
            },
          }
        : mayHaveChanged),
    },
    orderBy: { id: 'asc' },
    take: limit,
    select: { id: true, tenantId: true },
  })
}

/** The Brief a session is on. */
export async function findExecutionBriefId(
  tenantId: string,
  executionId: string
): Promise<string | null> {
  const row = await prisma.execution.findFirst({
    where: { tenantId, id: executionId },
    select: { briefId: true },
  })
  return row?.briefId ?? null
}
