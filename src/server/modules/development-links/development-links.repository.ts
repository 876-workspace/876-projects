import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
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
    return {
      updated: links.length,
      runIds: links.map((link) => link.runId),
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
      metadata: toInputJson(params.metadata),
      updatedAt: params.updatedAt,
    },
  })
  return toRow(row as PrismaDevelopmentLinkRow)
}

export async function upsertGitHub(
  params: CreateDevelopmentLinkParams,
  organizationId: string,
  trigger?:
    'development.pull-request.opened' | 'development.pull-request.merged'
): Promise<DevelopmentLinkRow> {
  return prisma.$transaction(async (tx) => {
    const key = {
      workItemId: params.workItemId,
      kind: params.kind,
      externalId: params.externalId,
    }
    const existing = await tx.workItemDevelopmentLink.findUnique({
      where: { workItemId_kind_externalId: key },
    })
    const row = await tx.workItemDevelopmentLink.upsert({
      where: { workItemId_kind_externalId: key },
      create: { ...params, metadata: toInputJson(params.metadata) },
      update: {
        url: params.url,
        label: params.label,
        state: params.state,
        repositoryId: params.repositoryId,
        ...(params.codePullRequestId !== undefined
          ? { codePullRequestId: params.codePullRequestId }
          : {}),
        metadata: toInputJson(params.metadata),
        updatedAt: params.updatedAt,
      },
    })
    if (trigger && existing?.state !== params.state) {
      await appendOutboxEvent(tx, {
        tenantId: params.tenantId,
        type: trigger,
        subjectType: 'work-item',
        subjectId: params.workItemId,
        payload: {
          organizationId,
          developmentLinkId: row.id,
          repositoryId: params.repositoryId,
          url: params.url,
        },
      })
    }
    return toRow(row as PrismaDevelopmentLinkRow)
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
