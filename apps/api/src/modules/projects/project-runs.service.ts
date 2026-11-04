import { prisma } from '../../db/index.js'
import { fromDbUnixSeconds } from '../../platform/timestamps.js'
import { getError, type ProjectsError } from '../../http/errors.js'

export type ProjectRunPullRequest = {
  id: string
  number: number
  title: string | null
  url: string
  state: string
  draft: boolean
  checksState: string
  reviewState: string
}

export type ProjectRunExecution = {
  id: string
  agentKey: string | null
  actorKind: string
  harnessKey: string | null
  status: string
  startedAt: number | null
  endedAt: number | null
  exitReason: string | null
}

export type ProjectRunItem = {
  id: string
  number: number
  title: string
  summary: string | null
  status: string
  createdAt: number
  updatedAt: number
  issue: {
    id: string
    identifier: string
    title: string
    teamId: string | null
    teamName: string | null
    teamKey: string | null
  }
  latestExecution: ProjectRunExecution | null
  executions: ProjectRunExecution[]
  pullRequests: ProjectRunPullRequest[]
  verificationsCount: number
  failedVerificationsCount: number
}

/** Rows read before grouping; `truncated` is set when older Runs were cut. */
export const PROJECT_RUNS_LIMIT = 200
const PROJECT_RUN_DEVELOPMENT_LINK_LIMIT = 500
const PROJECT_RUN_PULL_REQUEST_LIMIT = 10

export type ProjectRunsGrouped = {
  /** True when more Runs exist than were read; groups show the newest ones. */
  truncated: boolean
  active: ProjectRunItem[]
  needsAttention: ProjectRunItem[]
  completed: ProjectRunItem[]
  availableTeams: Array<{ id: string; key: string; name: string }>
  availableAgents: string[]
  availableIssues: Array<{ id: string; identifier: string; title: string }>
}

export async function getProjectRunsRollup(
  tenantId: string,
  projectId: string,
  filters: { teamId?: string; issueId?: string; agent?: string } = {}
): Promise<{ data: ProjectRunsGrouped | null; error: ProjectsError | null }> {
  const project = await prisma.project.findFirst({
    where: { tenantId, id: projectId },
    select: { id: true },
  })
  if (!project) {
    return { data: null, error: getError('projects/project-not-found') }
  }

  // 1. Query the newest runs, bounded; one extra row detects truncation.
  // Runs of deleted Issues are excluded, matching progress counts.
  const allRuns = await prisma.run.findMany({
    where: {
      tenantId,
      projectId,
      status: { not: 'canceled' },
      ...(filters.issueId ? { issueId: filters.issueId } : {}),
      issue: {
        is: {
          deletedAt: null,
          ...(filters.teamId ? { teamId: filters.teamId } : {}),
        },
      },
      ...(filters.agent
        ? {
            executions: {
              some: {
                OR: [
                  { harnessKey: filters.agent },
                  { modelKey: filters.agent },
                  { role: filters.agent },
                ],
              },
            },
          }
        : {}),
    },
    include: {
      issue: {
        select: {
          id: true,
          identifier: true,
          title: true,
          teamId: true,
          team: { select: { id: true, key: true, name: true } },
        },
      },
      executions: {
        orderBy: { startedAt: 'desc' },
        take: 5,
        select: {
          id: true,
          role: true,
          modelKey: true,
          harnessKey: true,
          status: true,
          startedAt: true,
          finishedAt: true,
          terminationReason: true,
        },
      },
      verifications: {
        select: {
          id: true,
          name: true,
          status: true,
        },
      },
    },
    orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
    take: PROJECT_RUNS_LIMIT + 1,
  })
  const truncated = allRuns.length > PROJECT_RUNS_LIMIT
  const runs = truncated ? allRuns.slice(0, PROJECT_RUNS_LIMIT) : allRuns

  // 2. Query development links for PRs
  const runIds = runs.map((r) => r.id)
  const issueIds = [...new Set(runs.map((r) => r.issueId))]

  const devLinks =
    runIds.length === 0
      ? []
      : await prisma.workItemDevelopmentLink.findMany({
          where: {
            tenantId,
            OR: [
              { runId: { in: runIds } },
              // Issue-level links carry no Run; Run-bound links belong to
              // their own Run and never to a sibling.
              { runId: null, workItemId: { in: issueIds } },
            ],
            codePullRequestId: { not: null },
          },
          orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
          take: PROJECT_RUN_DEVELOPMENT_LINK_LIMIT,
          include: {
            codePullRequest: {
              select: {
                id: true,
                number: true,
                title: true,
                url: true,
                state: true,
                draft: true,
                checksState: true,
                reviewState: true,
              },
            },
          },
        })

  // Map PRs by runId and by workItemId
  const prsByRunId = new Map<string, ProjectRunPullRequest[]>()
  const prsByIssueId = new Map<string, ProjectRunPullRequest[]>()

  for (const link of devLinks) {
    if (!link.codePullRequest) continue
    const pr: ProjectRunPullRequest = {
      id: link.codePullRequest.id,
      number: link.codePullRequest.number,
      title: link.codePullRequest.title,
      url: link.codePullRequest.url,
      state: link.codePullRequest.state,
      draft: link.codePullRequest.draft,
      checksState: link.codePullRequest.checksState,
      reviewState: link.codePullRequest.reviewState,
    }

    if (link.runId) {
      const list = prsByRunId.get(link.runId) ?? []
      if (!list.some((p) => p.id === pr.id)) list.push(pr)
      prsByRunId.set(link.runId, list)
    } else {
      const list = prsByIssueId.get(link.workItemId) ?? []
      if (!list.some((p) => p.id === pr.id)) list.push(pr)
      prsByIssueId.set(link.workItemId, list)
    }
  }

  // Issue-level links are attributed to the Issue's newest Run only.
  const newestRunByIssue = new Map<string, { id: string; number: number }>()
  for (const run of runs) {
    const current = newestRunByIssue.get(run.issueId)
    if (!current || run.number > current.number)
      newestRunByIssue.set(run.issueId, { id: run.id, number: run.number })
  }

  // 3. Assemble items and groups
  const active: ProjectRunItem[] = []
  const needsAttention: ProjectRunItem[] = []
  const completed: ProjectRunItem[] = []

  const teamsMap = new Map<string, { id: string; key: string; name: string }>()
  const agentsSet = new Set<string>()
  const issuesMap = new Map<
    string,
    { id: string; identifier: string; title: string }
  >()

  for (const run of runs) {
    if (run.issue.team) {
      teamsMap.set(run.issue.team.id, {
        id: run.issue.team.id,
        key: run.issue.team.key,
        name: run.issue.team.name,
      })
    }
    issuesMap.set(run.issue.id, {
      id: run.issue.id,
      identifier: run.issue.identifier,
      title: run.issue.title,
    })

    const runExecutions: ProjectRunExecution[] = run.executions.map((e) => {
      const agentLabel = e.harnessKey ?? e.modelKey ?? e.role
      if (agentLabel) agentsSet.add(agentLabel)
      return {
        id: e.id,
        agentKey: e.harnessKey ?? e.modelKey ?? null,
        actorKind: e.role,
        harnessKey: e.harnessKey,
        status: e.status,
        startedAt: e.startedAt ? fromDbUnixSeconds(e.startedAt) : null,
        endedAt: e.finishedAt ? fromDbUnixSeconds(e.finishedAt) : null,
        exitReason: e.terminationReason,
      }
    })

    const runPRs = [
      ...(prsByRunId.get(run.id) ?? []),
      ...(newestRunByIssue.get(run.issueId)?.id === run.id
        ? (prsByIssueId.get(run.issueId) ?? [])
        : []),
    ]
    const dedupePRs = [...new Map(runPRs.map((p) => [p.id, p])).values()].slice(
      0,
      PROJECT_RUN_PULL_REQUEST_LIMIT
    )

    const failedVerifications = run.verifications.filter(
      (v) => v.status === 'failed'
    ).length

    const item: ProjectRunItem = {
      id: run.id,
      number: run.number,
      title: run.title,
      summary: run.summary,
      status: run.status,
      createdAt: fromDbUnixSeconds(run.createdAt),
      updatedAt: fromDbUnixSeconds(run.updatedAt),
      issue: {
        id: run.issue.id,
        identifier: run.issue.identifier,
        title: run.issue.title,
        teamId: run.issue.teamId,
        teamName: run.issue.team?.name ?? null,
        teamKey: run.issue.team?.key ?? null,
      },
      latestExecution: runExecutions[0] ?? null,
      executions: runExecutions,
      pullRequests: dedupePRs,
      verificationsCount: run.verifications.length,
      failedVerificationsCount: failedVerifications,
    }

    // Determine group:
    const hasFailedExecution = runExecutions.some((e) => e.status === 'failed')
    const isAttention =
      run.status === 'blocked' ||
      run.status === 'failed' ||
      hasFailedExecution ||
      failedVerifications > 0

    if (isAttention) {
      needsAttention.push(item)
    } else if (run.status === 'completed') {
      completed.push(item)
    } else {
      active.push(item)
    }
  }

  return {
    data: {
      truncated,
      active,
      needsAttention,
      completed,
      availableTeams: [...teamsMap.values()],
      availableAgents: [...agentsSet.values()],
      availableIssues: [...issuesMap.values()],
    },
    error: null,
  }
}
