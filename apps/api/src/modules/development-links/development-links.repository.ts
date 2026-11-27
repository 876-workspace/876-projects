import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { getLogger } from '../../platform/logger.js'
import type { DevelopmentLinkRow } from './development-links.serializers.js'
import { appendOutboxEvent } from '../automation/index.js'

export function listRunDevelopmentEvidence(
  tenantId: string,
  runIds: string[],
  executionIds: string[],
  db: Prisma.TransactionClient = prisma
) {
  return db.workItemDevelopmentLink.findMany({
    where: {
      tenantId,
      OR: [
        { runId: { in: runIds } },
        { runId: null, executionId: { in: executionIds } },
      ],
    },
    select: {
      id: true,
      runId: true,
      kind: true,
      state: true,
      url: true,
      createdAt: true,
      updatedAt: true,
      executionId: true,
    },
  })
}

export async function findRunPullRequest(
  tenantId: string,
  runId: string,
  repositoryId?: string | null
) {
  if (!repositoryId) {
    const repositories = await prisma.workItemDevelopmentLink.findMany({
      where: {
        tenantId,
        runId,
        kind: 'pull-request',
        repositoryId: { not: null },
      },
      select: { repositoryId: true },
      distinct: ['repositoryId'],
      take: 2,
    })
    if (repositories.length !== 1) return null
    repositoryId = repositories[0]!.repositoryId
  }
  return prisma.workItemDevelopmentLink.findFirst({
    where: {
      tenantId,
      runId,
      repositoryId: repositoryId ?? { not: null },
      kind: 'pull-request',
    },
    orderBy: { updatedAt: 'desc' },
  })
}

export function listPullRequestRuns(
  tenantId: string,
  repositoryId: string,
  url: string
) {
  return prisma.workItemDevelopmentLink.findMany({
    where: {
      tenantId,
      repositoryId,
      kind: 'pull-request',
      url,
      runId: { not: null },
    },
    select: { runId: true },
    distinct: ['runId'],
    take: 101,
  })
}

type PrismaDevelopmentLinkRow = {
  id: string
  tenantId: string
  workItemId: string
  kind: string
  url: string
  label: string | null
  externalId: string
  state: string | null
  runId: string | null
  executionId: string | null
  repositoryId: string | null
  codePullRequestId: string | null
  tier?: string | null
  referenceSource?: string | null
  metadata: Prisma.JsonValue | null
  createdAt: bigint
  updatedAt: bigint
}

function toMetadataRecord(
  value: Prisma.JsonValue | null
): Record<string, unknown> | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'object' && !Array.isArray(value))
    return value as Record<string, unknown>
  return null
}

function toRow(row: PrismaDevelopmentLinkRow): DevelopmentLinkRow {
  return { ...row, metadata: toMetadataRecord(row.metadata) }
}

function toJsonValue(value: unknown): Prisma.InputJsonValue | null {
  if (value === null || value === undefined) return null
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  )
    return value
  if (Array.isArray(value)) return value.map(toJsonValue)
  if (typeof value === 'object') {
    const converted: Record<string, Prisma.InputJsonValue | null> = {}
    for (const [key, entry] of Object.entries(value as Record<string, unknown>))
      converted[key] = toJsonValue(entry)
    return converted
  }
  return null
}

function toInputJson(
  value: Record<string, unknown> | null | undefined
): Prisma.NullableJsonNullValueInput | Prisma.InputJsonValue | undefined {
  if (value === undefined) return undefined
  if (value === null) return Prisma.DbNull
  return toJsonValue(value) ?? Prisma.DbNull
}

export type CreateDevelopmentLinkParams = Omit<
  DevelopmentLinkRow,
  'label' | 'externalId' | 'state' | 'metadata'
> & {
  label: string | null
  externalId: string
  state: string | null
  metadata?: Record<string, unknown> | null
}

export async function list(
  tenantId: string,
  workItemId: string
): Promise<DevelopmentLinkRow[]> {
  const rows = await prisma.workItemDevelopmentLink.findMany({
    where: { tenantId, workItemId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
  return (rows as PrismaDevelopmentLinkRow[]).map(toRow)
}

export async function applyMergedPullRequest(
  tenantId: string,
  repositoryId: string,
  url: string,
  headRevision: string,
  mergeRevision: string,
  baseRevision?: string
) {
  return prisma.$transaction(async (tx) => {
    const links = await tx.workItemDevelopmentLink.findMany({
      where: { tenantId, repositoryId, kind: 'pull-request', url },
    })
    for (const link of links) {
      const metadata =
        link.metadata &&
        typeof link.metadata === 'object' &&
        !Array.isArray(link.metadata)
          ? link.metadata
          : {}
      await tx.workItemDevelopmentLink.update({
        where: { id: link.id },
        data: {
          state: 'merged',
          metadata: {
            ...metadata,
            headRevision,
            mergeRevision,
            // Only stored when the signed envelope carried it; older
            // receipts keep no baseRevision rather than a fabricated one.
            ...(baseRevision ? { baseRevision } : {}),
            source: 'github-signed-merge',
          },
          updatedAt: BigInt(Math.floor(Date.now() / 1000)),
        },
      })
    }
    // Issues whose merged link is closing-tier and has no other open closing
    // pull request: only these may move to Done.
    const doneIssueIds: string[] = []
    for (const link of links) {
      if (link.tier !== 'closing' || doneIssueIds.includes(link.workItemId))
        continue
      const stillOpen = await tx.workItemDevelopmentLink.count({
        where: {
          tenantId,
          workItemId: link.workItemId,
          kind: 'pull-request',
          tier: 'closing',
          state: 'open',
          id: { not: link.id },
        },
      })
      if (stillOpen === 0) doneIssueIds.push(link.workItemId)
    }
    return {
      updated: links.length,
      runIds: links.map((link) => link.runId),
      doneIssueIds,
    }
  })
}

export async function retrieve(
  tenantId: string,
  id: string
): Promise<DevelopmentLinkRow | null> {
  const row = await prisma.workItemDevelopmentLink.findFirst({
    where: { id, tenantId },
  })
  if (!row) return null
  return toRow(row as PrismaDevelopmentLinkRow)
}

export async function upsert(
  params: CreateDevelopmentLinkParams
): Promise<DevelopmentLinkRow> {
  const row = await prisma.workItemDevelopmentLink.upsert({
    where: {
      workItemId_kind_externalId: {
        workItemId: params.workItemId,
        kind: params.kind,
        externalId: params.externalId,
      },
    },
    create: { ...params, metadata: toInputJson(params.metadata) },
    update: {
      url: params.url,
      label: params.label,
      state: params.state,
      runId: params.runId,
      executionId: params.executionId,
      repositoryId: params.repositoryId,
      ...(params.referenceSource
        ? { tier: params.tier ?? null, referenceSource: params.referenceSource }
        : {}),
      metadata: toInputJson(params.metadata),
      updatedAt: params.updatedAt,
    },
  })
  return toRow(row as PrismaDevelopmentLinkRow)
}

/** Metadata keys recording that a once-per-link event has fired. */
const ONCE_MARKS = ['defaultBranchSeen']

export type DevelopmentEventInput = {
  trigger: string
  payload: Record<string, unknown>
}

/**
 * Creates or updates one automatic link. A manual link keeps its tier and
 * source: webhooks refresh its state but never reclassify it. Returns whether
 * this call created the row so first-time events fire once.
 */
export async function upsertGitHub(
  params: CreateDevelopmentLinkParams,
  organizationId: string,
  options: {
    onCreate?: (link: DevelopmentLinkRow) => DevelopmentEventInput | undefined
    /**
     * Fires once per link, the first time this key is seen, whether that is on
     * creation or a later call. The mark lives in the link metadata, so a
     * commit that reached a feature branch first still fires on the default branch.
     */
    onFirst?: {
      key: string
      event: (link: DevelopmentLinkRow) => DevelopmentEventInput
    }
  } = {}
): Promise<{ row: DevelopmentLinkRow; created: boolean }> {
  return prisma.$transaction(async (tx) => {
    const key = {
      workItemId: params.workItemId,
      kind: params.kind,
      externalId: params.externalId,
    }
    const existing = await tx.workItemDevelopmentLink.findUnique({
      where: { workItemId_kind_externalId: key },
    })
    const keepManual = existing?.referenceSource === 'manual'
    const previousMetadata =
      existing?.metadata &&
      typeof existing.metadata === 'object' &&
      !Array.isArray(existing.metadata)
        ? (existing.metadata as Record<string, unknown>)
        : {}
    const markKey = options.onFirst?.key
    // A mark set by an earlier call survives later, unrelated calls.
    const preserved = Object.fromEntries(
      Object.entries(previousMetadata).filter(([name]) =>
        ONCE_MARKS.includes(name)
      )
    )
    const alreadyMarked = Boolean(markKey && previousMetadata[markKey])
    const metadata = {
      ...params.metadata,
      ...preserved,
      ...(markKey ? { [markKey]: true } : {}),
    }
    const row = await tx.workItemDevelopmentLink.upsert({
      where: { workItemId_kind_externalId: key },
      create: { ...params, metadata: toInputJson(metadata) },
      update: {
        url: params.url,
        label: params.label,
        state: params.state,
        repositoryId: params.repositoryId,
        ...(params.codePullRequestId !== undefined
          ? { codePullRequestId: params.codePullRequestId }
          : {}),
        ...(keepManual
          ? {}
          : {
              tier: params.tier ?? null,
              referenceSource: params.referenceSource ?? null,
            }),
        metadata: toInputJson(metadata),
        updatedAt: params.updatedAt,
      },
    })
    const serialized = toRow(row as PrismaDevelopmentLinkRow)
    const event = existing
      ? options.onFirst && !alreadyMarked
        ? options.onFirst.event(serialized)
        : undefined
      : (options.onCreate?.(serialized) ??
        (options.onFirst ? options.onFirst.event(serialized) : undefined))
    if (event)
      await appendOutboxEvent(tx, {
        tenantId: params.tenantId,
        type: event.trigger as never,
        subjectType: 'work-item',
        subjectId: params.workItemId,
        deliveryId:
          typeof event.payload['deliveryId'] === 'string'
            ? event.payload['deliveryId']
            : null,
        payload: { organizationId, ...event.payload },
      })
    return { row: serialized, created: !existing }
  })
}

type IssueMatch = {
  id: string
  identifier: string
  projectId: string | null
  teamId: string | null
}

/**
 * Resolves candidate identifiers in one query. A candidate costs nothing unless
 * its prefix is a project key (or an alias prefix) in this tenant, so text such
 * as UTF-8 or SHA-256 never reaches the issue lookup.
 */
export async function resolveIssuesByIdentifiers(
  tenantId: string,
  identifiers: readonly string[]
): Promise<Map<string, IssueMatch>> {
  const result = new Map<string, IssueMatch>()
  if (identifiers.length === 0) return result
  const rows = await prisma.$queryRaw<
    Array<{
      candidate: string
      id: string
      identifier: string
      project_id: string | null
      team_id: string | null
    }>
  >`
    WITH cand AS (
      SELECT DISTINCT c AS candidate, split_part(c, '-', 1) AS prefix
      FROM unnest(${[...identifiers]}::text[]) AS c
    ),
    keyed AS (
      SELECT candidate FROM cand
      WHERE EXISTS (
          SELECT 1 FROM projects_projects p
          WHERE p.tenant_id = ${tenantId} AND upper(p.key) = cand.prefix)
        OR EXISTS (
          SELECT 1 FROM projects_issue_identifier_aliases a
          WHERE a.tenant_id = ${tenantId} AND starts_with(a.identifier, cand.prefix || '-'))
    )
    SELECT k.candidate, i.id, i.identifier, i.project_id, i.team_id
    FROM keyed k
    JOIN projects_issues i
      ON i.tenant_id = ${tenantId} AND i.identifier = k.candidate AND i.deleted_at IS NULL
    UNION ALL
    SELECT k.candidate, i.id, i.identifier, i.project_id, i.team_id
    FROM keyed k
    JOIN projects_issue_identifier_aliases a
      ON a.tenant_id = ${tenantId} AND a.identifier = k.candidate
    JOIN projects_issues i
      ON i.tenant_id = a.tenant_id AND i.id = a.issue_id AND i.deleted_at IS NULL`
  for (const row of rows)
    if (!result.has(row.candidate))
      result.set(row.candidate, {
        id: row.id,
        identifier: row.identifier,
        projectId: row.project_id,
        teamId: row.team_id,
      })
  return result
}

export async function listSuppressedWorkItems(
  tenantId: string,
  kind: string,
  externalId: string,
  workItemIds: readonly string[]
): Promise<Set<string>> {
  if (workItemIds.length === 0) return new Set()
  const rows = await prisma.developmentLinkSuppression.findMany({
    where: { tenantId, kind, externalId, workItemId: { in: [...workItemIds] } },
    select: { workItemId: true },
  })
  return new Set(rows.map((row) => row.workItemId))
}

export async function suppress(params: {
  id: string
  tenantId: string
  workItemId: string
  kind: string
  externalId: string
  createdBy: string
  createdAt: bigint
}) {
  await prisma.developmentLinkSuppression.upsert({
    where: {
      workItemId_kind_externalId: {
        workItemId: params.workItemId,
        kind: params.kind,
        externalId: params.externalId,
      },
    },
    create: params,
    update: {},
  })
}

/** A manual relink lifts the tombstone. */
export async function clearSuppression(
  tenantId: string,
  workItemId: string,
  kind: string,
  externalId: string
) {
  await prisma.developmentLinkSuppression.deleteMany({
    where: { tenantId, workItemId, kind, externalId },
  })
}

/** A skip word retracts an automatic link but never a manual one. */
export async function deleteAutomaticLink(
  tenantId: string,
  workItemId: string,
  kind: string,
  externalId: string
) {
  const removed = await prisma.workItemDevelopmentLink.deleteMany({
    where: {
      tenantId,
      workItemId,
      kind,
      externalId,
      NOT: { referenceSource: 'manual' },
    },
  })
  return removed.count
}

export type LinkedPullRequestRow = {
  id: string
  tier: string | null
  state: string
}

/** Pull requests linked to an Issue with their provider state, for the final-PR gate. */
export async function listLinkedPullRequests(
  tenantId: string,
  workItemId: string
): Promise<LinkedPullRequestRow[]> {
  const links = await prisma.workItemDevelopmentLink.findMany({
    where: {
      tenantId,
      workItemId,
      kind: 'pull-request',
      codePullRequestId: { not: null },
    },
    select: {
      tier: true,
      codePullRequest: { select: { id: true, state: true } },
    },
    take: 200,
  })
  return links.flatMap((link) =>
    link.codePullRequest
      ? [
          {
            id: link.codePullRequest.id,
            tier: link.tier,
            state: link.codePullRequest.state,
          },
        ]
      : []
  )
}

/**
 * Open pull requests whose only linked Issue is this one, by a closing or
 * non-closing link. Used when canceling the Issue should close its pull requests.
 */
export async function listExclusivelyLinkedOpenPullRequests(
  tenantId: string,
  workItemId: string
) {
  const links = await prisma.workItemDevelopmentLink.findMany({
    where: {
      tenantId,
      workItemId,
      kind: 'pull-request',
      tier: { in: ['closing', 'non-closing'] },
      codePullRequest: { is: { state: 'open' } },
    },
    select: {
      codePullRequest: {
        select: {
          id: true,
          number: true,
          repositoryId: true,
          developmentLinks: { select: { workItemId: true } },
        },
      },
    },
    take: 50,
  })
  return links.flatMap((link) => {
    const pr = link.codePullRequest
    if (!pr) return []
    if (pr.developmentLinks.some((other) => other.workItemId !== workItemId))
      return []
    return [{ id: pr.id, number: pr.number, repositoryId: pr.repositoryId }]
  })
}

/** Issues linked to a pull request, with the facts event payloads need. */
export async function listPullRequestIssueLinks(
  tenantId: string,
  codePullRequestId: string
) {
  const links = await prisma.workItemDevelopmentLink.findMany({
    where: { tenantId, codePullRequestId, kind: 'pull-request' },
    select: {
      id: true,
      tier: true,
      referenceSource: true,
      workItemId: true,
      workItem: { select: { projectId: true, teamId: true, identifier: true } },
    },
    take: 100,
  })
  return links
}

/**
 * Drops events a delivery already enqueued, matched by trigger, work item and
 * delivery id, so a retried receipt emits each trigger exactly once.
 */
export async function withoutDeliveredEvents<
  T extends { trigger: string; workItemId: string },
>(tenantId: string, deliveryId: string, events: readonly T[]): Promise<T[]> {
  if (events.length === 0) return []
  const existing = await prisma.automationEvent.findMany({
    where: {
      tenantId,
      type: { in: [...new Set(events.map((event) => event.trigger))] },
      subjectId: { in: [...new Set(events.map((event) => event.workItemId))] },
      deliveryId,
    },
    select: { type: true, subjectId: true },
  })
  const seen = new Set(existing.map((row) => `${row.type}:${row.subjectId}`))
  return events.filter(
    (event) => !seen.has(`${event.trigger}:${event.workItemId}`)
  )
}

export function appendDevelopmentEvents(
  tenantId: string,
  events: ReadonlyArray<{
    trigger: string
    workItemId: string
    payload: Record<string, unknown>
  }>
) {
  if (events.length === 0) return Promise.resolve()
  return prisma.$transaction(async (tx) => {
    for (const event of events)
      await appendOutboxEvent(tx, {
        tenantId,
        type: event.trigger as never,
        subjectType: 'work-item',
        subjectId: event.workItemId,
        payload: event.payload,
        deliveryId:
          typeof event.payload['deliveryId'] === 'string'
            ? event.payload['deliveryId']
            : null,
      })
  })
}

export async function update(
  tenantId: string,
  id: string,
  params: {
    label?: string | null
    state?: string | null
    runId?: string | null
    executionId?: string | null
    repositoryId?: string | null
    metadata?: Record<string, unknown> | null
    tier?: string | null
    updatedAt: bigint
  }
): Promise<DevelopmentLinkRow> {
  const row = await prisma.workItemDevelopmentLink.update({
    where: { id, tenantId },
    data: { ...params, metadata: toInputJson(params.metadata) },
  })
  return toRow(row as PrismaDevelopmentLinkRow)
}

export async function hardDelete(tenantId: string, id: string): Promise<void> {
  await prisma.workItemDevelopmentLink.delete({ where: { id, tenantId } })
}

/** Point every PR link of one repository at its Code domain state. */
export async function attachCodePullRequest(
  tenantId: string,
  repositoryId: string,
  url: string,
  codePullRequestId: string
) {
  const updated = await prisma.workItemDevelopmentLink.updateMany({
    where: {
      tenantId,
      repositoryId,
      kind: 'pull-request',
      url,
      NOT: { codePullRequestId },
    },
    data: { codePullRequestId },
  })
  return updated.count
}

/** Keep stored GitHub URLs resolvable after a repository rename or transfer. */
export async function rewriteRepositoryUrls(
  tenantId: string,
  repositoryId: string,
  fromPrefix: string,
  toPrefix: string
) {
  return prisma.$executeRaw`
    UPDATE work_item_development_links
    SET url = ${toPrefix} || substr(url, ${fromPrefix.length + 1})
    WHERE tenant_id = ${tenantId}
      AND repository_id = ${repositoryId}
      AND starts_with(url, ${fromPrefix})`
}

export async function listCodePullRequestIds(
  tenantId: string,
  workItemId: string
) {
  const rows = await prisma.workItemDevelopmentLink.findMany({
    where: { tenantId, workItemId, codePullRequestId: { not: null } },
    select: { codePullRequestId: true },
    distinct: ['codePullRequestId'],
    take: 50,
  })
  return rows.flatMap((row) =>
    row.codePullRequestId ? [row.codePullRequestId] : []
  )
}

const DEPLOYMENT_PR_LIMIT = 200
const DEPLOYMENT_LINK_LIMIT = 1000
const deploymentLog = getLogger('development-links')

/** Total order for equal timestamps: terminal beats pending, failure beats success. */
function deploymentStateRank(state: string | null | undefined): number {
  switch (state) {
    case 'success':
    case 'succeeded':
      return 1
    case 'inactive':
      return 2
    case 'failure':
    case 'failed':
    case 'error':
      return 3
    default:
      return 0
  }
}

/**
 * True when the incoming deployment status is strictly newer than the stored
 * one under (observedAt, state rank, deployment id). An identical replay is
 * not newer, so it is a no-op. A missing timestamp never beats a stored row.
 */
function deploymentSupersedes(
  existing: {
    observedAt: number | null
    state: string | null
    deploymentId: string | null
  },
  incoming: {
    observedAt: number | null
    state: string
    deploymentId: string
  }
): boolean {
  if (incoming.observedAt === null) return false
  if (existing.observedAt === null) return true
  if (incoming.observedAt !== existing.observedAt)
    return incoming.observedAt > existing.observedAt
  const rank = deploymentStateRank(incoming.state)
  const existingRank = deploymentStateRank(existing.state)
  if (rank !== existingRank) return rank > existingRank
  return incoming.deploymentId > (existing.deploymentId ?? '')
}

export async function upsertDeploymentLinksForSha(params: {
  idFactory: () => string
  tenantId: string
  repositoryId: string
  fullName: string
  deploymentId: string
  sha: string
  environment: string
  state: string
  provider: string | null
  url: string | null
  /** Provider timestamp. Null means unknown and never overwrites a stored row. */
  observedAt: number | null
  now: bigint
}): Promise<number> {
  const prs = await prisma.codePullRequest.findMany({
    where: {
      tenantId: params.tenantId,
      repositoryId: params.repositoryId,
      OR: [{ headSha: params.sha }, { mergeCommitSha: params.sha }],
    },
    select: { id: true },
    take: DEPLOYMENT_PR_LIMIT + 1,
  })
  if (prs.length === 0) return 0
  if (prs.length > DEPLOYMENT_PR_LIMIT) {
    deploymentLog.warn({
      msg: 'Deployment matched more pull requests than the limit; extra links skipped',
      tenantId: params.tenantId,
      repositoryId: params.repositoryId,
      limit: DEPLOYMENT_PR_LIMIT,
    })
  }

  const prIds = prs.slice(0, DEPLOYMENT_PR_LIMIT).map((pr) => pr.id)
  const prLinks = await prisma.workItemDevelopmentLink.findMany({
    where: {
      tenantId: params.tenantId,
      kind: 'pull-request',
      codePullRequestId: { in: prIds },
    },
    select: { workItemId: true, codePullRequestId: true },
    orderBy: { workItemId: 'asc' },
    take: DEPLOYMENT_LINK_LIMIT + 1,
  })
  if (prLinks.length === 0) return 0
  if (prLinks.length > DEPLOYMENT_LINK_LIMIT) {
    deploymentLog.warn({
      msg: 'Deployment matched more linked Issues than the limit; extra links skipped',
      tenantId: params.tenantId,
      repositoryId: params.repositoryId,
      limit: DEPLOYMENT_LINK_LIMIT,
    })
  }

  // Deduplicate by workItemId
  const byWorkItem = new Map<string, string | null>()
  for (const link of prLinks.slice(0, DEPLOYMENT_LINK_LIMIT)) {
    if (!byWorkItem.has(link.workItemId)) {
      byWorkItem.set(link.workItemId, link.codePullRequestId)
    }
  }

  const externalId = `${params.repositoryId}:${params.environment}`
  const fallbackUrl = `https://github.com/${params.fullName}/commit/${params.sha}`
  const lockKey = (workItemId: string) =>
    `${params.tenantId}:${workItemId}:deployment:${externalId}`
  let upserted = 0

  for (const [workItemId, codePullRequestId] of byWorkItem.entries()) {
    await prisma.$transaction(async (tx) => {
      // Serializes concurrent deliveries for one Issue and environment, so the
      // read below cannot be overtaken before the write. The row may not exist
      // yet, which a row lock could not cover.
      const lock = lockKey(workItemId)
      await tx.$queryRaw`WITH lock AS MATERIALIZED (SELECT pg_advisory_xact_lock(hashtext(${lock}), 877)) SELECT TRUE AS locked FROM lock`
      const key = {
        workItemId,
        kind: 'deployment',
        externalId,
      }
      const existing = await tx.workItemDevelopmentLink.findUnique({
        where: { workItemId_kind_externalId: key },
      })
      const existingMeta = toMetadataRecord(existing?.metadata ?? null)
      if (
        existing &&
        !deploymentSupersedes(
          {
            observedAt:
              typeof existingMeta?.observedAt === 'number'
                ? existingMeta.observedAt
                : null,
            state: existing.state ?? null,
            deploymentId:
              typeof existingMeta?.deploymentId === 'string'
                ? existingMeta.deploymentId
                : null,
          },
          {
            observedAt: params.observedAt,
            state: params.state,
            deploymentId: params.deploymentId,
          }
        )
      )
        return
      // Without a provider timestamp only a first sighting is recorded; it
      // carries 0 so any dated status supersedes it.
      const observedAt = params.observedAt ?? 0

      const resolvedUrl =
        params.url ??
        (typeof existingMeta?.url === 'string' ? existingMeta.url : null) ??
        existing?.url ??
        fallbackUrl

      const metadata = {
        environment: params.environment,
        status: params.state,
        url:
          params.url ??
          (typeof existingMeta?.url === 'string' ? existingMeta.url : null),
        sha: params.sha,
        deploymentId: params.deploymentId,
        provider: params.provider,
        observedAt,
      }

      await tx.workItemDevelopmentLink.upsert({
        where: { workItemId_kind_externalId: key },
        create: {
          id: params.idFactory(),
          tenantId: params.tenantId,
          workItemId,
          kind: 'deployment',
          url: resolvedUrl,
          label: params.environment,
          externalId,
          state: params.state,
          runId: null,
          executionId: null,
          repositoryId: params.repositoryId,
          codePullRequestId,
          tier: null,
          referenceSource: 'github-deployment',
          metadata: toInputJson(metadata),
          createdAt: params.now,
          updatedAt: params.now,
        },
        update: {
          url: resolvedUrl,
          label: params.environment,
          state: params.state,
          repositoryId: params.repositoryId,
          ...(codePullRequestId ? { codePullRequestId } : {}),
          metadata: toInputJson(metadata),
          updatedAt: params.now,
        },
      })
      upserted++
    })
  }

  return upserted
}

export async function getProjectGitHubConfig(
  tenantId: string,
  projectId: string
) {
  return prisma.gitHubProjectConfig.findFirst({
    where: { tenantId, projectId },
  })
}

export async function claimSmartCommitExecution(params: {
  id: string
  tenantId: string
  commitSha: string
  issueId: string
  command: string
  createdAt: bigint
}): Promise<boolean> {
  const result = await prisma.gitHubSmartCommitExecution.createMany({
    data: [params],
    skipDuplicates: true,
  })
  return result.count === 1
}

/** Releases a claim whose action failed, so a retried delivery can try again. */
export async function releaseSmartCommitExecution(params: {
  tenantId: string
  commitSha: string
  issueId: string
  command: string
}): Promise<void> {
  await prisma.gitHubSmartCommitExecution.deleteMany({ where: params })
}

/** Whether the pushing repository is attached to the Issue's Project. */
export async function isRepositoryInProject(
  tenantId: string,
  projectId: string,
  repositoryId: string
): Promise<boolean> {
  const link = await prisma.projectRepository.findFirst({
    where: { tenantId, projectId, repositoryId },
    select: { id: true },
  })
  return Boolean(link)
}

export async function findAuthorUserIdByGitHubId(
  tenantId: string,
  githubUserId: string
): Promise<string | null> {
  const link = await prisma.gitHubUserLink.findUnique({
    where: { tenantId_githubUserId: { tenantId, githubUserId } },
    select: { userId: true },
  })
  return link?.userId ?? null
}

/** Resolves a link by GitHub login; logins are case-insensitive on GitHub. */
export async function findAuthorLinkByGitHubLogin(
  tenantId: string,
  githubLogin: string
): Promise<{ userId: string; githubUserId: string } | null> {
  const links = await prisma.gitHubUserLink.findMany({
    where: {
      tenantId,
      githubLogin: { equals: githubLogin, mode: 'insensitive' },
    },
    select: { userId: true, githubUserId: true },
    take: 2,
  })
  // An ambiguous login is never guessed.
  return links.length === 1 ? links[0]! : null
}

export async function resolveTeamNewScope(
  tenantId: string,
  key: string
): Promise<{ projectId: string; teamId: string | null } | null> {
  const normalizedKey = key.trim().toUpperCase()
  const team = await prisma.team.findFirst({
    where: {
      tenantId,
      key: { equals: normalizedKey, mode: 'insensitive' },
      status: 'active',
    },
    select: {
      id: true,
      projectTeams: {
        select: { projectId: true },
        orderBy: { createdAt: 'asc' },
        take: 1,
      },
    },
  })
  if (team && team.projectTeams[0]?.projectId) {
    return { projectId: team.projectTeams[0].projectId, teamId: team.id }
  }

  const project = await prisma.project.findFirst({
    where: {
      tenantId,
      key: { equals: normalizedKey, mode: 'insensitive' },
      archivedAt: null,
    },
    select: { id: true },
  })
  if (project) {
    return { projectId: project.id, teamId: team?.id ?? null }
  }

  return null
}

type TeamNewClaim =
  | { status: 'claimed' }
  | { status: 'existing'; issueId: string }
  | { status: 'busy' }

/**
 * Claims (tenant, repository, PR number) for Issue creation. Exactly one
 * caller gets `claimed`; a PR whose Issue already exists reads `existing`; a
 * live claim without an Issue reads `busy` until its lease runs out.
 */
export async function claimTeamNewPullRequest(params: {
  id: string
  tenantId: string
  repositoryId: string
  pullRequestNumber: number
  now: bigint
  staleBefore: bigint
}): Promise<TeamNewClaim> {
  const created = await prisma.gitHubTeamNewClaim.createMany({
    data: [
      {
        id: params.id,
        tenantId: params.tenantId,
        repositoryId: params.repositoryId,
        pullRequestNumber: params.pullRequestNumber,
        claimedAt: params.now,
      },
    ],
    skipDuplicates: true,
  })
  if (created.count === 1) return { status: 'claimed' }
  const where = {
    tenantId: params.tenantId,
    repositoryId: params.repositoryId,
    pullRequestNumber: params.pullRequestNumber,
  }
  const existing = await prisma.gitHubTeamNewClaim.findFirst({ where })
  if (existing?.issueId)
    return { status: 'existing', issueId: existing.issueId }
  const taken = await prisma.gitHubTeamNewClaim.updateMany({
    where: { ...where, issueId: null, claimedAt: { lt: params.staleBefore } },
    data: { claimedAt: params.now },
  })
  return taken.count === 1 ? { status: 'claimed' } : { status: 'busy' }
}

export async function recordTeamNewIssue(
  connection: { tenantId: string; repositoryId: string },
  pullRequestNumber: number,
  issueId: string
): Promise<void> {
  await prisma.gitHubTeamNewClaim.updateMany({
    where: {
      tenantId: connection.tenantId,
      repositoryId: connection.repositoryId,
      pullRequestNumber,
    },
    data: { issueId },
  })
}

export async function releaseTeamNewClaim(
  connection: { tenantId: string; repositoryId: string },
  pullRequestNumber: number
): Promise<void> {
  await prisma.gitHubTeamNewClaim.deleteMany({
    where: {
      tenantId: connection.tenantId,
      repositoryId: connection.repositoryId,
      pullRequestNumber,
      issueId: null,
    },
  })
}
