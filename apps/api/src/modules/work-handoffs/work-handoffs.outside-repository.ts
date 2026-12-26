import {
  EXTERNAL_WORK_SOURCE_PREFIX,
  canonicalExternalPullRequest,
} from '@876/projects/contracts'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { exceptHandoffSessions } from '../delivery/handoff-runtime.js'

/** A session 876 ran itself: not a cloud agent's, and not a record of outside work. */
const ownSession = {
  ...exceptHandoffSessions,
  OR: [
    { sourceRef: null },
    { NOT: { sourceRef: { startsWith: EXTERNAL_WORK_SOURCE_PREFIX } } },
  ],
} satisfies Prisma.ExecutionWhereInput

/** The repositories each of these projects is linked to; every project when null. */
export function listLinkedRepositories(
  tenantId: string,
  projectIds: readonly string[] | null
) {
  return prisma.projectRepository.findMany({
    where: {
      tenantId,
      ...(projectIds ? { projectId: { in: [...projectIds] } } : {}),
    },
    select: {
      projectId: true,
      repositoryId: true,
      repository: {
        select: {
          defaultBranch: true,
          githubConnection: {
            select: { fullName: true, defaultBranch: true },
          },
        },
      },
    },
  })
}

export function findProjectByRef(tenantId: string, ref: string) {
  return prisma.project.findFirst({
    where: { tenantId, OR: [{ id: ref }, { key: ref.toUpperCase() }] },
    select: { id: true },
  })
}

const pullRequestSelect = {
  id: true,
  repositoryId: true,
  number: true,
  url: true,
  title: true,
  draft: true,
  headBranch: true,
  checksState: true,
  reviewState: true,
  openedAt: true,
  latestActivityAt: true,
  lastEventAt: true,
  bodyAgentKey: true,
  statedIssueKeys: true,
  setAgentKey: true,
  setModel: true,
} satisfies Prisma.CodePullRequestSelect

export type OpenPullRequestRow = Prisma.CodePullRequestGetPayload<{
  select: typeof pullRequestSelect
}>

export function openPullRequestsQuery(
  tenantId: string,
  repositoryIds: string[],
  skip: number,
  take: number
) {
  return {
    where: { tenantId, state: 'open', repositoryId: { in: repositoryIds } },
    orderBy: [
      { latestActivityAt: { sort: 'desc', nulls: 'last' } },
      { id: 'desc' },
    ],
    select: pullRequestSelect,
    skip,
    take,
  } satisfies Prisma.CodePullRequestFindManyArgs
}

export function listOpenPullRequests(
  tenantId: string,
  repositoryIds: string[],
  skip: number,
  take: number
): Promise<OpenPullRequestRow[]> {
  return prisma.codePullRequest.findMany(
    openPullRequestsQuery(tenantId, repositoryIds, skip, take)
  )
}

export function findOpenPullRequest(
  tenantId: string,
  url: string
): Promise<OpenPullRequestRow | null> {
  return prisma.codePullRequest.findFirst({
    where: {
      tenantId,
      state: 'open',
      url: { equals: url, mode: 'insensitive' },
    },
    select: pullRequestSelect,
  })
}

/** Development links that name these pull requests or their head branches. */
export function listLinks(tenantId: string, rows: OpenPullRequestRow[]) {
  return prisma.workItemDevelopmentLink.findMany({
    where: {
      tenantId,
      OR: [
        { codePullRequestId: { in: rows.map(({ id }) => id) } },
        {
          kind: 'pull-request',
          url: { in: rows.map(({ url }) => url), mode: 'insensitive' },
        },
        {
          kind: 'branch',
          repositoryId: { in: rows.map((row) => row.repositoryId) },
          externalId: { in: rows.flatMap((row) => row.headBranch ?? []) },
        },
      ],
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      kind: true,
      url: true,
      externalId: true,
      repositoryId: true,
      codePullRequestId: true,
      runId: true,
      executionId: true,
      tier: true,
      referenceSource: true,
      workItem: {
        select: {
          id: true,
          identifier: true,
          projectId: true,
          deletedAt: true,
        },
      },
      execution: {
        select: {
          sourceRef: true,
          runtimeBinding: { select: { provider: true } },
          handoffItems: {
            select: { id: true },
          },
        },
      },
    },
  })
}

export function listRunBranches(
  tenantId: string,
  branches: string[],
  projectIds: string[]
) {
  return prisma.run.findMany({
    where: {
      tenantId,
      workingBranch: { in: branches },
      projectId: { in: projectIds },
    },
    select: { workingBranch: true, projectId: true },
  })
}

/** Branches that 876 sessions hold an Issue on, or have uncommitted work in. */
export async function listSessionBranches(
  tenantId: string,
  branches: string[]
): Promise<{ repository: string; branch: string; since: bigint }[]> {
  const [claims, checkouts] = await Promise.all([
    prisma.issueClaim.findMany({
      where: { tenantId, branch: { in: branches }, execution: ownSession },
      select: { repository: true, branch: true, startedAt: true },
    }),
    prisma.uncommittedWork.findMany({
      where: {
        tenantId,
        branch: { in: branches },
        executionId: { not: null },
      },
      select: { repository: true, branch: true, executionId: true },
    }),
  ])
  const sessions = checkouts.length
    ? await prisma.execution.findMany({
        where: {
          tenantId,
          id: { in: checkouts.flatMap((row) => row.executionId ?? []) },
          ...ownSession,
        },
        select: { id: true, createdAt: true },
      })
    : []
  const startedAt = new Map(sessions.map((row) => [row.id, row.createdAt]))
  return [
    ...claims.flatMap((row) =>
      row.repository && row.branch
        ? [
            {
              repository: row.repository,
              branch: row.branch,
              since: row.startedAt,
            },
          ]
        : []
    ),
    ...checkouts.flatMap((row) => {
      const since = startedAt.get(row.executionId ?? '')
      return row.branch && since !== undefined
        ? [{ repository: row.repository, branch: row.branch, since }]
        : []
    }),
  ]
}

/** Outside work recorded by hand with `execution.record_external`, newest first. */
export function listExternalRecords(tenantId: string, urls: string[]) {
  return prisma.execution.findMany({
    where: {
      tenantId,
      // Recorded canonically, so an exact match can use the unique index.
      sourceRef: {
        in: urls.map(
          (url) =>
            EXTERNAL_WORK_SOURCE_PREFIX +
            (canonicalExternalPullRequest(url) ?? url)
        ),
      },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { sourceRef: true, harnessKey: true, rawModelIdentifier: true },
  })
}

const handoffItemSelect = {
  id: true,
  pullRequestUrl: true,
  position: true,
  handoff: {
    select: {
      id: true,
      projectId: true,
      harnessKey: true,
      model: true,
      status: true,
    },
  },
} satisfies Prisma.WorkHandoffItemSelect

export type OwningHandoffItem = Prisma.WorkHandoffItemGetPayload<{
  select: typeof handoffItemSelect
}>

/** Handoff items that name these pull requests, by report or by their session. */
export function listNamingItems(
  tenantId: string,
  urls: string[],
  itemIds: string[]
): Promise<OwningHandoffItem[]> {
  return prisma.workHandoffItem.findMany({
    where: {
      tenantId,
      OR: [
        { pullRequestUrl: { in: urls, mode: 'insensitive' } },
        { id: { in: itemIds } },
      ],
    },
    orderBy: [{ createdAt: 'desc' }, { position: 'asc' }],
    select: handoffItemSelect,
  })
}

export function listBranchMarks(
  tenantId: string,
  repositoryIds: string[],
  branches: string[]
) {
  return prisma.codeBranchAgentMark.findMany({
    where: {
      tenantId,
      repositoryId: { in: repositoryIds },
      branch: { in: branches },
    },
    select: { repositoryId: true, branch: true, agentKey: true },
  })
}

export function setAgent(
  tenantId: string,
  pullRequestId: string,
  data: {
    setAgentKey: string
    setModel: string | null
    setByUserId: string | null
    setAt: bigint
    updatedAt: bigint
  }
) {
  return prisma.codePullRequest.update({
    where: { tenantId_id: { tenantId, id: pullRequestId } },
    data,
    select: pullRequestSelect,
  })
}
