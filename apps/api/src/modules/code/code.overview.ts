import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { prisma } from '../../db/index.js'
import * as automation from '../automation/index.js'
import * as tenants from '../tenants/index.js'
import {
  combineVerification,
  loadVerificationStates,
} from './code.verification.js'
import { summarizePullRequest, type PullRequestSummary } from './code.summary.js'
import * as repository from './code.repository.js'

/** App permissions and events the Code surfaces need; compared to what GitHub granted. */
export const REQUIRED_APP_PERMISSIONS: Record<string, 'read' | 'write'> = {
  metadata: 'read',
  pull_requests: 'read',
  contents: 'write',
  checks: 'read',
  issues: 'write',
}
export const REQUIRED_APP_EVENTS = [
  'pull_request',
  'pull_request_review',
  'check_run',
  'check_suite',
  'push',
  'installation',
  'repository',
] as const

const LEVEL = { read: 1, write: 2, admin: 3 } as const
const rank = (value: unknown) =>
  typeof value === 'string' && value in LEVEL
    ? LEVEL[value as keyof typeof LEVEL]
    : 0

export function missingAppPermissions(granted: unknown): string[] {
  const have =
    granted && typeof granted === 'object'
      ? (granted as Record<string, unknown>)
      : {}
  return Object.entries(REQUIRED_APP_PERMISSIONS)
    .filter(([name, need]) => rank(have[name]) < LEVEL[need])
    .map(([name, need]) => `${name}: ${need}`)
}

export function missingAppEvents(subscribed: unknown): string[] {
  const have = Array.isArray(subscribed) ? subscribed : []
  return REQUIRED_APP_EVENTS.filter((e) => !have.includes(e))
}

/** What the person should do next, in plain words. */
export function connectionAdvice(
  state: string,
  missing: readonly string[]
): string | null {
  if (state === 'suspended')
    return 'The GitHub App is suspended. Ask a GitHub organization owner to unsuspend it in GitHub settings.'
  if (state === 'removed')
    return 'The GitHub App was uninstalled. Reinstall it on GitHub, then register the new installation. Existing links and history are kept.'
  if (missing.length > 0)
    return 'The GitHub App needs more access. A GitHub organization owner must accept the updated permissions.'
  return null
}

async function tenantId(organizationId: string) {
  const tenant = await tenants.resolveTenant(organizationId)
  return tenant?.id ?? null
}

export async function getGitHubOverview(
  organizationId: string,
  scope?: { unrestricted: boolean; readableIds: ReadonlySet<string> } | null
): Promise<ServiceResult<Record<string, unknown>>> {
  const tid = await tenantId(organizationId)
  if (!tid) return { data: null, error: getError('projects/tenant-not-found') }
  const isScoped = Boolean(scope && !scope.unrestricted)
  const readableIds = scope?.readableIds
  const projectFilter = isScoped
    ? { projectId: { in: [...(readableIds ?? [])] } }
    : {}
  const [installations, connections, links, configs, lastSynced, autoRules] =
    await Promise.all([
      prisma.gitHubWorkspaceInstallation.findMany({
        where: { tenantId: tid },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
      prisma.gitHubRepositoryConnection.findMany({
        where: { tenantId: tid },
        orderBy: { fullName: 'asc' },
        take: 500,
      }),
      prisma.projectRepository.findMany({
        where: { tenantId: tid, ...projectFilter },
        select: {
          repositoryId: true,
          project: {
            select: {
              id: true,
              name: true,
              teams: { select: { teamId: true }, take: 10 },
            },
          },
        },
        take: 1000,
      }),
      prisma.gitHubProjectConfig.findMany({
        where: { tenantId: tid, ...projectFilter },
        take: 200,
      }),
      prisma.codePullRequest.aggregate({
        where: { tenantId: tid },
        _max: { lastSyncedAt: true },
      }),
      prisma.automationRule.findMany({
        where: {
          tenantId: tid,
          deletedAt: null,
          trigger: { startsWith: 'development.' },
        },
        orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
        take: 50,
      }),
    ])
  const visibleLinks = isScoped
    ? links.filter((l) => readableIds!.has(l.project.id))
    : links
  const visibleConfigs = isScoped
    ? configs.filter((c) => readableIds!.has(c.projectId))
    : configs
  const visibleAutoRules = isScoped
    ? autoRules.filter((r) => !r.projectId || readableIds!.has(r.projectId))
    : autoRules
  const installationIds = installations.map((i) => i.installationId)
  const [lastReceipt, failing, pending] = installationIds.length
    ? await Promise.all([
        prisma.gitHubWebhookReceipt.aggregate({
          where: { installationId: { in: installationIds } },
          _max: { createdAt: true },
        }),
        prisma.gitHubWebhookReceipt.findMany({
          where: {
            installationId: { in: installationIds },
            status: 'pending',
            attempts: { gt: 0 },
          },
          select: { eventKind: true, attempts: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
          take: 10,
        }),
        prisma.gitHubWebhookReceipt.count({
          where: { installationId: { in: installationIds }, status: 'pending' },
        }),
      ])
    : [{ _max: { createdAt: null } }, [], 0]
  const primary =
    installations.find((i) => i.state === 'active') ?? installations[0]
  const missingPermissions = primary
    ? missingAppPermissions(primary.permissions)
    : []
  const missingEvents = primary ? missingAppEvents(primary.events) : []
  const projectsByRepo = new Map<
    string,
    { id: string; name: string; teamIds: string[] }[]
  >()
  for (const link of visibleLinks) {
    const list = projectsByRepo.get(link.repositoryId) ?? []
    list.push({
      id: link.project.id,
      name: link.project.name,
      teamIds: link.project.teams.map((t) => t.teamId),
    })
    projectsByRepo.set(link.repositoryId, list)
  }
  const projectIds = [
    ...new Set([
      ...visibleLinks.map((l) => l.project.id),
      ...visibleConfigs.map((c) => c.projectId),
      ...visibleAutoRules.flatMap((r) => (r.projectId ? [r.projectId] : [])),
    ]),
  ]
  const rawProjects = projectIds.length
    ? await prisma.project.findMany({
        where: { tenantId: tid, id: { in: projectIds } },
        select: { id: true, name: true },
        take: 200,
      })
    : []
  const projects = isScoped
    ? rawProjects.filter((p) => readableIds!.has(p.id))
    : rawProjects
  const projectMap = new Map(projects.map((p) => [p.id, p]))
  const configByProject = new Map(visibleConfigs.map((c) => [c.projectId, c]))

  const precedenceLabels: Record<number, string> = {
    1: 'Project + exact branch',
    2: 'Project + regex branch',
    3: 'Team + branch',
    4: 'Project-wide',
    5: 'Team-wide',
    6: 'Workspace (Tenant)',
  }

  const automationRules = visibleAutoRules.map((rule) => {
    const devCond = (
      rule.developmentConditions && typeof rule.developmentConditions === 'object'
        ? rule.developmentConditions
        : {}
    ) as {
      targetBranch?: { type?: string; value?: string }
    }
    const targetBranchExact =
      devCond.targetBranch?.type === 'exact'
        ? devCond.targetBranch.value ?? null
        : null
    const targetBranchRegex =
      devCond.targetBranch?.type === 'regex'
        ? devCond.targetBranch.value ?? null
        : null
    const hasBranch = Boolean(targetBranchExact || targetBranchRegex)

    let rank = 6
    if (rule.projectId) {
      rank = targetBranchRegex ? 2 : targetBranchExact ? 1 : 4
    } else if (rule.teamId) {
      rank = hasBranch ? 3 : 5
    }

    const actionList: string[] = Array.isArray(rule.actions)
      ? (rule.actions as any[]).map((a) => {
          if (a.type === 'no-action') return 'No action'
          if (a.type === 'assign-github-actor') return 'Assign GitHub actor'
          if (a.type === 'set-field')
            return `Set ${a.fieldKey ?? 'field'} to ${a.value ?? ''}`
          return a.type ?? 'Custom action'
        })
      : []

    const proj = rule.projectId ? projectMap.get(rule.projectId) : null

    return {
      id: rule.id,
      name: rule.name,
      trigger: rule.trigger,
      mode: rule.mode,
      priority: rule.priority,
      enabled: rule.enabled,
      scope: (rule.projectId
        ? 'project'
        : rule.teamId
          ? 'team'
          : 'workspace') as 'project' | 'team' | 'workspace',
      projectId: rule.projectId,
      projectName: proj?.name ?? null,
      teamId: rule.teamId,
      targetBranch: targetBranchExact,
      targetBranchRegex,
      actions: actionList.length ? actionList : ['No action'],
      precedenceRank: rank,
      precedenceLabel: precedenceLabels[rank] ?? `Rank ${rank}`,
    }
  })
  return {
    data: {
      object: 'github-overview',
      connection: {
        state: primary ? primary.state : 'not_connected',
        accountLogin: primary?.accountLogin ?? null,
        installationId: primary?.installationId ?? null,
        suspendedAt: primary?.suspendedAt ? Number(primary.suspendedAt) : null,
        removedAt: primary?.removedAt ? Number(primary.removedAt) : null,
        missingPermissions,
        missingEvents,
        advice: primary
          ? connectionAdvice(primary.state, [
              ...missingPermissions,
              ...missingEvents,
            ])
          : 'Install the 876 GitHub App on your GitHub organization, then register the installation.',
      },
      repositories: connections.map((c) => ({
        repositoryId: c.repositoryId,
        fullName: c.fullName,
        defaultBranch: c.defaultBranch,
        isPrivate: c.isPrivate,
        isArchived: c.isArchived,
        enabled: c.enabled,
        access: c.removedAt
          ? 'removed'
          : c.isArchived
            ? 'archived'
            : c.enabled
              ? 'active'
              : 'disabled',
        projects: projectsByRepo.get(c.repositoryId) ?? [],
      })),
      health: {
        lastWebhookAt: lastReceipt._max.createdAt
          ? Number(lastReceipt._max.createdAt)
          : null,
        lastReconcileAt: lastSynced._max.lastSyncedAt
          ? Number(lastSynced._max.lastSyncedAt)
          : null,
        pendingWebhooks: pending,
        recentFailures: failing.map((f) => ({
          eventKind: f.eventKind,
          attempts: f.attempts,
          at: Number(f.createdAt),
        })),
        missingPermissions,
        missingEvents,
      },
      projectOptions: projects.map((p) => {
        const c = configByProject.get(p.id)
        return {
          projectId: p.id,
          projectName: p.name,
          configured: Boolean(c),
          publicationPolicy: c?.publicationPolicy ?? 'suggest',
          primaryRepositoryId: c?.primaryRepositoryId ?? null,
          branchFormat: c?.branchFormat ?? '{identifier}-{slug}',
          linkbacksEnabled: c?.linkbacksEnabled ?? false,
          cancelClosesPullRequests: c?.cancelClosesPullRequests ?? false,
          allowMergeFromProjects: c?.allowMergeFromProjects ?? false,
          requireVerificationForMerge: c?.requireVerificationForMerge ?? false,
        }
      }),
      automationRules,
    },
    error: null,
  }
}

export async function setRepositoryEnabled(
  organizationId: string,
  repositoryId: string,
  enabled: boolean
): Promise<ServiceResult<{ repositoryId: string; enabled: boolean }>> {
  const tid = await tenantId(organizationId)
  if (!tid) return { data: null, error: getError('projects/tenant-not-found') }
  const connection = await prisma.gitHubRepositoryConnection.findFirst({
    where: { tenantId: tid, repositoryId },
    include: { installation: true },
  })
  if (!connection)
    return {
      data: null,
      error: getError('projects/github-repository-not-connected'),
    }
  // A repository GitHub no longer grants cannot be re-enabled from here.
  if (enabled && (connection.removedAt || connection.installation.state !== 'active'))
    return {
      data: null,
      error: getError('projects/github-integration-removed'),
    }
  await prisma.gitHubRepositoryConnection.update({
    where: { repositoryId: connection.repositoryId },
    data: { enabled, updatedAt: BigInt(Math.floor(Date.now() / 1000)) },
  })
  return { data: { repositoryId, enabled }, error: null }
}

/** Recent shadow results: what an observing rule would have changed, and why not. */
export async function listShadowResults(
  organizationId: string,
  scope?: { unrestricted: boolean; readableIds: ReadonlySet<string> } | null
): Promise<ServiceResult<unknown[]>> {
  const tid = await tenantId(organizationId)
  if (!tid) return { data: null, error: getError('projects/tenant-not-found') }
  const runs = await prisma.automationRun.findMany({
    where: { tenantId: tid, status: 'SHADOW_ONLY' },
    orderBy: { createdAt: 'desc' },
    take: 50,
    select: {
      id: true,
      ruleId: true,
      issueId: true,
      selectedReason: true,
      skipReason: true,
      createdAt: true,
      rule: { select: { name: true, trigger: true, projectId: true } },
    },
  })
  let visibleRuns = runs
  if (scope && !scope.unrestricted) {
    const issueIds = [
      ...new Set(runs.map((r) => r.issueId).filter((id): id is string => Boolean(id))),
    ]
    const issueRows = issueIds.length
      ? await prisma.issue.findMany({
          where: { tenantId: tid, id: { in: issueIds } },
          select: { id: true, projectId: true },
        })
      : []
    const issueProject = new Map(issueRows.map((i) => [i.id, i.projectId]))
    visibleRuns = runs.filter((r) => {
      if (r.rule.projectId && !scope.readableIds.has(r.rule.projectId))
        return false
      if (r.issueId) {
        if (!issueProject.has(r.issueId)) return false
        const pid = issueProject.get(r.issueId)
        if (pid && !scope.readableIds.has(pid)) return false
      }
      return true
    })
  }
  return {
    data: visibleRuns.map((r) => ({
      id: r.id,
      ruleId: r.ruleId,
      ruleName: r.rule.name,
      trigger: r.rule.trigger,
      issueId: r.issueId,
      wouldChange: r.skipReason === null,
      reason: r.skipReason ?? r.selectedReason ?? 'Rule selected',
      at: Number(r.createdAt),
    })),
    error: null,
  }
}

/** The plan's suggested rules. Always shadow mode, so nothing changes state until someone activates them. */
export const SUGGESTED_RULES = [
  {
    name: 'Suggested: PR opened moves Issue to In progress',
    trigger: 'development.pull-request.opened',
    status: 'in-progress',
  },
  {
    name: 'Suggested: review requested moves Issue to In review',
    trigger: 'development.pull-request.review-requested',
    status: 'in-review',
  },
  {
    name: 'Suggested: merged PR moves Issue to Done',
    trigger: 'development.pull-request.merged',
    status: 'done',
  },
] as const

export async function applySuggestedRules(
  organizationId: string,
  savedByUserId: string | null
): Promise<ServiceResult<{ created: number; existing: number }>> {
  const tid = await tenantId(organizationId)
  if (!tid) return { data: null, error: getError('projects/tenant-not-found') }
  const existing = await prisma.automationRule.findMany({
    where: {
      tenantId: tid,
      deletedAt: null,
      name: { in: SUGGESTED_RULES.map((r) => r.name) },
    },
    select: { name: true },
    take: 10,
  })
  const have = new Set(existing.map((r) => r.name))
  let created = 0
  for (const rule of SUGGESTED_RULES) {
    if (have.has(rule.name)) continue
    const result = await automation.createRule(
      organizationId,
      {
        name: rule.name,
        trigger: rule.trigger,
        mode: 'shadow',
        enabled: true,
        priority: -100,
        actions: [{ type: 'set-field', fieldKey: 'status', value: rule.status }],
      } as Parameters<typeof automation.createRule>[1],
      savedByUserId
    )
    if (result.error) return { data: null, error: result.error }
    created++
  }
  return { data: { created, existing: have.size }, error: null }
}

/**
 * Bounded Project Code tab query. No N+1 queries.
 */
export async function getProjectCodeOverview(
  organizationId: string,
  projectId: string
): Promise<
  ServiceResult<{
    object: 'project-code-overview'
    projectId: string
    repositories: Array<{
      repositoryId: string
      name: string
      fullName: string | null
      defaultBranch: string | null
      isPrivate: boolean | null
      enabled: boolean
      access: string
    }>
    activePullRequests: PullRequestSummary[]
    recentMerges: PullRequestSummary[]
    failingChecks: Array<{
      pullRequestId: string
      number: number
      title: string | null
      repositoryName: string
      checksFailed: number
      checksTotal: number
      headSha: string | null
    }>
    automationScope: Array<{
      id: string
      name: string
      trigger: string
      mode: string
      priority: number
      scope: 'project' | 'tenant'
    }>
  }>
> {
  const tid = await tenantId(organizationId)
  if (!tid) return { data: null, error: getError('projects/tenant-not-found') }

  const project = await prisma.project.findFirst({
    where: { tenantId: tid, id: projectId },
    select: { id: true, name: true },
  })
  if (!project) return { data: null, error: getError('projects/project-not-found') }

  // 1. Mapped repositories for this project
  const projectRepos = await prisma.projectRepository.findMany({
    where: { tenantId: tid, projectId },
    include: { repository: true },
    take: 50,
  })
  const repoIds = projectRepos.map((pr) => pr.repositoryId)
  const connections = repoIds.length
    ? await prisma.gitHubRepositoryConnection.findMany({
        where: { tenantId: tid, repositoryId: { in: repoIds } },
        take: 50,
      })
    : []
  const connectionByRepoId = new Map(connections.map((c) => [c.repositoryId, c]))

  const repositories = projectRepos.map((pr) => {
    const conn = connectionByRepoId.get(pr.repositoryId)
    return {
      repositoryId: pr.repositoryId,
      name: pr.repository.name,
      fullName: conn?.fullName ?? null,
      defaultBranch: conn?.defaultBranch ?? null,
      isPrivate: conn?.isPrivate ?? null,
      enabled: conn?.enabled ?? false,
      access: conn
        ? conn.removedAt
          ? 'removed'
          : conn.isArchived
            ? 'archived'
            : conn.enabled
              ? 'active'
              : 'disabled'
        : 'unlinked',
    }
  })

  // 2. Active PRs and Recent Merges for Project work with readiness
  const issues = await prisma.issue.findMany({
    where: { tenantId: tid, projectId, deletedAt: null },
    select: { id: true },
    take: 500,
  })
  const issueIds = issues.map((i) => i.id)

  const links = issueIds.length
    ? await prisma.workItemDevelopmentLink.findMany({
        where: {
          tenantId: tid,
          workItemId: { in: issueIds },
          codePullRequestId: { not: null },
        },
        select: { codePullRequestId: true, workItemId: true },
        take: 500,
      })
    : []
  const prIds = [
    ...new Set(
      links.flatMap((l) => (l.codePullRequestId ? [l.codePullRequestId] : []))
    ),
  ]

  const [prRows, verificationMap, mergeEnabled] = prIds.length
    ? await Promise.all([
        prisma.codePullRequest.findMany({
          where: {
            tenantId: tid,
            id: { in: prIds },
            state: { in: ['open', 'merged'] },
          },
          include: {
            reviewers: { take: 50 },
            checks: { take: 100 },
            previews: { take: 10 },
          },
          orderBy: { updatedAt: 'desc' },
          take: 100,
        }),
        loadVerificationStates(tid, issueIds),
        repository.listMergeEnabledRepositoryIds(tid, repoIds),
      ])
    : [[], new Map(), new Set<string>()]

  const issueIdsByPrId = new Map<string, string[]>()
  for (const l of links) {
    if (!l.codePullRequestId) continue
    const existing = issueIdsByPrId.get(l.codePullRequestId) ?? []
    existing.push(l.workItemId)
    issueIdsByPrId.set(l.codePullRequestId, existing)
  }

  const now = Math.floor(Date.now() / 1000)
  const summaries = prRows.map((row) => {
    const linkedIssueIds = issueIdsByPrId.get(row.id) ?? []
    const states = linkedIssueIds.map(
      (id) => verificationMap.get(id) ?? 'not_required'
    )
    const verification = combineVerification(states)
    return summarizePullRequest(
      row,
      verification,
      now,
      mergeEnabled.has(row.repositoryId)
    )
  })

  const activePullRequests = summaries.filter((s) => s.state === 'open')
  const recentMerges = summaries
    .filter((s) => s.state === 'merged')
    .slice(0, 20)

  const failingChecks = activePullRequests
    .filter((pr) => pr.checksState === 'FAILING')
    .map((pr) => ({
      pullRequestId: pr.id,
      number: pr.number,
      title: pr.title,
      repositoryName: pr.repository.name ?? pr.repositoryId,
      checksFailed: pr.checks.failed,
      checksTotal: pr.checks.total,
      headSha: pr.headSha,
    }))

  // 3. Automation scope
  const rules = await prisma.automationRule.findMany({
    where: {
      tenantId: tid,
      deletedAt: null,
      trigger: { startsWith: 'development.' },
      OR: [{ projectId }, { projectId: null }],
    },
    orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
    take: 50,
  })

  const automationScope = rules.map((r) => ({
    id: r.id,
    name: r.name,
    trigger: r.trigger,
    mode: r.mode,
    priority: r.priority,
    scope: (r.projectId ? 'project' : 'tenant') as 'project' | 'tenant',
  }))

  return {
    data: {
      object: 'project-code-overview',
      projectId,
      repositories,
      activePullRequests,
      recentMerges,
      failingChecks,
      automationScope,
    },
    error: null,
  }
}
