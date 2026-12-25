import {
  EXTERNAL_WORK_SOURCE_PREFIX,
  EXTERNAL_WORKER_LABELS,
  externalWorkerHarnessSchema,
  externalWorkerModel,
  OUTSIDE_PULL_REQUEST_LIST_MAX,
  outsidePullRequestSchema,
  type ExternalWorkerHarness,
  type IdentifyOutsidePullRequestBody,
  type OutsideAgentSource,
  type OutsidePullRequest,
} from '@876/projects/contracts'
import { normalizeRepository } from '@876/projects/repository-identity'
import { getError, type ProjectsError } from '../../http/errors.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { resolveEnabledTenant, type ServiceResult } from '../delivery/index.js'
import {
  HANDOFF_RUNTIME_PROVIDER,
  isHandoffSession,
} from '../delivery/handoff-runtime.js'
import {
  attachCodePullRequestToLinks,
  create as createDevelopmentLink,
  referencesFromBranch,
  referencesFromTitle,
  resolveIssueIdentifiers,
} from '../development-links/index.js'
import * as issues from '../issues/index.js'
import * as outside from './work-handoffs.outside-repository.js'
import * as repository from './work-handoffs.repository.js'

/** The branch prefix of a worktree the daemon makes for a worker. */
const WORKER_BRANCH_PREFIX = 'eight76/'
const BATCH = 100
/** Open pull requests looked at in one read, newest first. */
const SCAN_LIMIT = 1000
const HANDOFF_LIMIT = 100

/** Project ids, or null for every project. */
export type ProjectIds = ReadonlySet<string> | null

type Repository = {
  fullName: string
  defaultBranch: string | null
  projectIds: string[]
}

type Link = Awaited<ReturnType<typeof outside.listLinks>>[number]
type Row = outside.OpenPullRequestRow

type Context = {
  tenantId: string
  readable: ProjectIds
  repositories: Map<string, Repository>
  handoffs: repository.WorkHandoffRow[]
  /** Open handoff items that already show a pull request. */
  claimed: Set<string>
}

async function readContext(
  tenantId: string,
  readable: ProjectIds,
  projectId: string | null
): Promise<Context> {
  const readableIds = readable ? [...readable] : null
  const links = await outside.listLinkedRepositories(tenantId, readableIds)
  const repositories = new Map<string, Repository>()
  for (const link of links) {
    const connection = link.repository.githubConnection
    if (!connection) continue
    const entry = repositories.get(link.repositoryId) ?? {
      fullName: connection.fullName,
      defaultBranch:
        connection.defaultBranch ?? link.repository.defaultBranch ?? null,
      projectIds: [],
    }
    entry.projectIds.push(link.projectId)
    repositories.set(link.repositoryId, entry)
  }
  if (projectId)
    for (const [id, entry] of repositories)
      if (!entry.projectIds.includes(projectId)) repositories.delete(id)
  const handoffs = repositories.size
    ? await repository.listHandoffs(
        tenantId,
        { state: 'open', limit: HANDOFF_LIMIT },
        readable ?? undefined
      )
    : []
  return {
    tenantId,
    readable,
    repositories,
    handoffs,
    claimed: new Set(
      handoffs.flatMap((handoff) =>
        handoff.items.filter((item) => item.pullRequestUrl).map(({ id }) => id)
      )
    ),
  }
}

/** A link a session of 876's own wrote, or one attributed to a Run. */
function ownLink(link: Link): boolean {
  const { execution } = link
  if (!execution) return link.runId !== null || link.executionId !== null
  return (
    !isHandoffSession(execution) &&
    !execution.sourceRef?.startsWith(EXTERNAL_WORK_SOURCE_PREFIX)
  )
}

const namesPullRequest = (link: Link, row: Row) =>
  link.kind === 'pull-request' &&
  (link.codePullRequestId === row.id ||
    repository.pullRequestKey(link.url) === repository.pullRequestKey(row.url))

const namesBranch = (link: Link, row: Row) =>
  link.kind === 'branch' &&
  link.repositoryId === row.repositoryId &&
  link.externalId === row.headBranch

/** Leaves out the pull requests 876 made itself. */
async function outsideRows(
  context: Context,
  rows: Row[],
  links: Link[]
): Promise<Row[]> {
  const branches = rows.flatMap((row) => row.headBranch ?? [])
  const projectIds = [
    ...new Set(
      rows.flatMap(
        (row) => context.repositories.get(row.repositoryId)?.projectIds ?? []
      )
    ),
  ]
  const [runs, sessions] = await Promise.all([
    outside.listRunBranches(context.tenantId, branches, projectIds),
    outside.listSessionBranches(context.tenantId, branches),
  ])
  const own = links.filter(ownLink)
  return rows.filter((row) => {
    if (own.some((link) => namesPullRequest(link, row))) return false
    const { fullName, defaultBranch, projectIds } = context.repositories.get(
      row.repositoryId
    )!
    const branch = row.headBranch
    // Everyone works on the default branch, so its name says nothing.
    if (!branch || branch === defaultBranch) return true
    if (branch.startsWith(WORKER_BRANCH_PREFIX)) return false
    if (own.some((link) => namesBranch(link, row))) return false
    if (
      runs.some(
        (run) =>
          run.workingBranch === branch && projectIds.includes(run.projectId)
      )
    )
      return false
    const name = normalizeRepository(`https://github.com/${fullName}`)
    // A session that reached the branch after the pull request was opened is
    // reviewing or repairing it, not its maker.
    return !sessions.some(
      (session) =>
        session.branch === branch &&
        normalizeRepository(session.repository) === name &&
        (row.openedAt === null || session.since <= row.openedAt)
    )
  })
}

type IssueRef = { id: string; identifier: string; projectId: string | null }

const canRead = (context: Context, projectId: string | null) =>
  context.readable === null ||
  (projectId !== null && context.readable.has(projectId))

/** The linked Issues, else the keys the title, branch or `Issues:` line name. */
async function issuesOf(
  context: Context,
  rows: Row[],
  links: Link[]
): Promise<Map<string, IssueRef[]>> {
  const linked = new Map(
    rows.map((row) => [
      row.id,
      links
        .filter(
          (link) =>
            namesPullRequest(link, row) &&
            // A bare mention in the body's prose is not an Issue of the work;
            // one on its `Issues:` line is.
            (link.referenceSource !== 'body' ||
              row.statedIssueKeys.includes(link.workItem.identifier)) &&
            link.tier !== 'skip' &&
            link.workItem.deletedAt === null
        )
        .map(({ workItem }) => workItem),
    ])
  )
  const keys = new Map(
    rows
      .filter((row) => !linked.get(row.id)!.length)
      .map((row) => [
        row.id,
        [
          ...[
            ...referencesFromTitle(row.title),
            ...referencesFromBranch(row.headBranch),
          ]
            .filter((reference) => reference.tier !== 'skip')
            .map((reference) => reference.identifier),
          ...row.statedIssueKeys,
        ],
      ])
  )
  const wanted = [...new Set([...keys.values()].flat())]
  const resolved = wanted.length
    ? await resolveIssueIdentifiers(context.tenantId, wanted)
    : new Map<string, IssueRef>()
  return new Map(
    rows.map((row) => {
      const found = linked.get(row.id)!.length
        ? linked.get(row.id)!
        : (keys.get(row.id) ?? []).flatMap((key) => resolved.get(key) ?? [])
      const unique = new Map(found.map((issue) => [issue.id, issue]))
      return [
        row.id,
        [...unique.values()].filter((issue) =>
          canRead(context, issue.projectId)
        ),
      ]
    })
  )
}

type Named = {
  agent: ExternalWorkerHarness
  model: string | null
  source: OutsideAgentSource
}

function named(
  agent: string | null | undefined,
  model: string | null | undefined,
  source: OutsideAgentSource
): Named | null {
  const harness = externalWorkerHarnessSchema.safeParse(agent)
  if (!harness.success) return null
  return {
    agent: harness.data,
    model: model || externalWorkerModel(harness.data, undefined) || null,
    source,
  }
}

type Owner = {
  harnessKey: string
  model: string
  /** The open handoff item that shows the pull request, when one does. */
  shown: { handoffId: string; position: number } | null
}

/**
 * The handoff whose work a pull request is: one that names it, else an open one
 * holding one of its Issues for an agent nothing else contradicts.
 */
function ownerOf(
  context: Context,
  row: Row,
  naming: outside.OwningHandoffItem[],
  issueIds: ReadonlySet<string>,
  knownAgent: string | null
): Owner | null {
  const url = repository.pullRequestKey(row.url)
  const item = naming.find(
    (entry) =>
      !entry.pullRequestUrl ||
      repository.pullRequestKey(entry.pullRequestUrl) === url
  )
  const open = context.handoffs.flatMap((handoff) =>
    handoff.items.map((entry) => ({ handoff, entry }))
  )
  if (item) {
    const onOpenHandoff = open.some(({ entry }) => entry.id === item.id)
    const reported = item.pullRequestUrl !== null
    const shows = onOpenHandoff && (reported || !context.claimed.has(item.id))
    if (shows) context.claimed.add(item.id)
    return {
      harnessKey: item.handoff.harnessKey,
      model: item.handoff.model,
      shown: shows
        ? { handoffId: item.handoff.id, position: item.position }
        : null,
    }
  }
  const match = open.find(
    ({ handoff, entry }) =>
      entry.status !== 'released' &&
      !context.claimed.has(entry.id) &&
      (!knownAgent || knownAgent === handoff.harnessKey) &&
      repository.itemIssues(entry).some((issue) => issueIds.has(issue.id))
  )
  if (!match) return null
  context.claimed.add(match.entry.id)
  return {
    harnessKey: match.handoff.harnessKey,
    model: match.handoff.model,
    shown: { handoffId: match.handoff.id, position: match.entry.position },
  }
}

/** Names each pull request: its Issues, its agent and the handoff that owns it. */
async function presentRows(
  context: Context,
  rows: Row[],
  links: Link[]
): Promise<OutsidePullRequest[]> {
  if (!rows.length) return []
  const urls = rows.map(({ url }) => url)
  const sessionItemIds = links.flatMap((link) =>
    link.execution?.runtimeBinding?.provider === HANDOFF_RUNTIME_PROVIDER
      ? link.execution.handoffItems.map(({ id }) => id)
      : []
  )
  const [issuesByRow, records, namingItems, branchMarks] = await Promise.all([
    issuesOf(context, rows, links),
    outside.listExternalRecords(context.tenantId, urls),
    outside.listNamingItems(context.tenantId, urls, sessionItemIds),
    outside.listBranchMarks(
      context.tenantId,
      [...new Set(rows.map(({ repositoryId }) => repositoryId))],
      rows.flatMap((row) => row.headBranch ?? [])
    ),
  ])
  return rows.map((row) => {
    const url = repository.pullRequestKey(row.url)
    const issueRefs = issuesByRow.get(row.id) ?? []
    const record = records.find(
      ({ sourceRef }) =>
        repository.pullRequestKey(
          sourceRef!.slice(EXTERNAL_WORK_SOURCE_PREFIX.length)
        ) === url
    )
    const byHand =
      named(row.setAgentKey, row.setModel, 'set') ??
      named(record?.harnessKey, record?.rawModelIdentifier, 'set')
    const mark =
      named(row.bodyAgentKey, null, 'mark') ??
      named(
        branchMarks.find(
          (entry) =>
            entry.repositoryId === row.repositoryId &&
            entry.branch === row.headBranch
        )?.agentKey,
        null,
        'mark'
      )
    const sessionItems = new Set(
      links.flatMap((link) =>
        namesPullRequest(link, row) && link.execution
          ? link.execution.handoffItems.map(({ id }) => id)
          : []
      )
    )
    const owner = ownerOf(
      context,
      row,
      namingItems.filter(
        (item) =>
          sessionItems.has(item.id) ||
          (item.pullRequestUrl !== null &&
            repository.pullRequestKey(item.pullRequestUrl) === url)
      ),
      new Set(issueRefs.map(({ id }) => id)),
      (byHand ?? mark)?.agent ?? null
    )
    const name = byHand ??
      (owner ? named(owner.harnessKey, owner.model, 'handoff') : null) ??
      mark ?? {
        agent: 'cloud-agent' as const,
        model: null,
        source: 'unknown' as const,
      }
    return {
      object: 'projects.outside-pull-request',
      title: row.title ?? `PR #${row.number}`,
      url: row.url,
      repository: context.repositories.get(row.repositoryId)!.fullName,
      number: row.number,
      agent: name.agent,
      agentName: EXTERNAL_WORKER_LABELS[name.agent],
      model: name.model,
      agentSource: name.source,
      issueKeys: issueRefs.map(({ identifier }) => identifier),
      draft: row.draft,
      checksState: outsidePullRequestSchema.shape.checksState.parse(
        row.checksState
      ),
      reviewState: outsidePullRequestSchema.shape.reviewState.parse(
        row.reviewState
      ),
      openedAt: row.openedAt === null ? null : Number(row.openedAt),
      lastActivityAt: Number(row.latestActivityAt ?? row.lastEventAt),
      handoffId: owner?.shown?.handoffId ?? null,
      handoffPosition: owner?.shown?.position ?? null,
    }
  })
}

export async function listOutsidePullRequests(
  organizationId: string,
  query: { projectId?: string },
  readable: ProjectIds
): Promise<ServiceResult<{ items: OutsidePullRequest[]; hasMore: boolean }>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const tenantId = tenant.data.id
  const project = query.projectId
    ? await outside.findProjectByRef(tenantId, query.projectId)
    : null
  const empty = { data: { items: [], hasMore: false }, error: null }
  if (query.projectId && !project) return empty
  const context = await readContext(tenantId, readable, project?.id ?? null)
  const repositoryIds = [...context.repositories.keys()]
  if (!repositoryIds.length) return empty

  const items: OutsidePullRequest[] = []
  for (let skip = 0; skip < SCAN_LIMIT; skip += BATCH) {
    const rows = await outside.listOpenPullRequests(
      tenantId,
      repositoryIds,
      skip,
      BATCH
    )
    const links = rows.length ? await outside.listLinks(tenantId, rows) : []
    const found = await outsideRows(context, rows, links)
    items.push(...(await presentRows(context, found, links)))
    if (rows.length < BATCH || items.length > OUTSIDE_PULL_REQUEST_LIST_MAX)
      break
  }
  return {
    data: {
      items: items.slice(0, OUTSIDE_PULL_REQUEST_LIST_MAX),
      hasMore: items.length > OUTSIDE_PULL_REQUEST_LIST_MAX,
    },
    error: null,
  }
}

export type IdentifyOptions = {
  setByUserId: string | null
  readable: ProjectIds
  writable: ProjectIds
}

/** Records what a person or orchestrator says. Events never replace it. */
export async function identifyOutsidePullRequest(
  organizationId: string,
  input: IdentifyOutsidePullRequestBody,
  options: IdentifyOptions
): Promise<ServiceResult<OutsidePullRequest>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const tenantId = tenant.data.id
  const missing = {
    data: null,
    error: getError('projects/github-pull-request-not-found'),
  }
  const context = await readContext(tenantId, options.readable, null)
  const row = await outside.findOpenPullRequest(tenantId, input.pullRequestUrl)
  const linked = row ? context.repositories.get(row.repositoryId) : undefined
  if (!row || !linked) return missing
  const canWrite = (projectId: string | null) =>
    options.writable === null ||
    (projectId !== null && options.writable.has(projectId))
  const forbidden = { data: null, error: getError('projects/forbidden') }
  if (!linked.projectIds.some(canWrite)) return forbidden

  let issue: { id: string; projectId: string | null } | null = null
  if (input.issue) {
    const found = await issues.retrieve(organizationId, input.issue)
    if (found.error !== null || !canRead(context, found.data.projectId))
      return {
        data: null,
        error: getError('projects/issue-not-found', { param: 'issue' }),
      }
    if (!canWrite(found.data.projectId)) return forbidden
    issue = found.data
  }

  const linkError = issue
    ? await linkIssue(organizationId, tenantId, issue.id, row)
    : null
  if (linkError) return { data: null, error: linkError }
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  const updated = await outside.setAgent(tenantId, row.id, {
    setAgentKey: input.agent,
    setModel: input.model ?? null,
    setByUserId: options.setByUserId,
    setAt: timestamp,
    updatedAt: timestamp,
  })
  const links = await outside.listLinks(tenantId, [updated])
  const [described] = await presentRows(context, [updated], links)
  return { data: described!, error: null }
}

/** A closing link, so that merging moves the Issue like any linked one. */
async function linkIssue(
  organizationId: string,
  tenantId: string,
  issueId: string,
  row: Row
): Promise<ProjectsError | null> {
  const existing = await outside.listLinks(tenantId, [row])
  // A session's own link already names the Issue; rewriting it would drop whose it is.
  if (
    existing.some(
      (link) =>
        link.workItem.id === issueId &&
        namesPullRequest(link, row) &&
        (link.executionId !== null || link.runId !== null)
    )
  )
    return null
  const created = await createDevelopmentLink(organizationId, issueId, {
    kind: 'pull-request',
    url: row.url,
    label: (row.title ?? `PR #${row.number}`).slice(0, 200),
    state: 'open',
    tier: 'closing',
    repositoryId: row.repositoryId,
  })
  if (created.error !== null) return created.error
  await attachCodePullRequestToLinks(
    { tenantId, repositoryId: row.repositoryId },
    row.url,
    row.id
  )
  return null
}
