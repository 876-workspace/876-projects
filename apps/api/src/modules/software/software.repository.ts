import { bindingIdentityKey } from './software.binding-identity.js'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import * as docs from '../docs/index.js'

export function projectIdentityKinds(tenantId: string, projectIds: string[]) {
  return prisma.softwareEntity.groupBy({
    by: ['projectId', 'kind'],
    where: {
      tenantId,
      projectId: { in: projectIds },
      archivedAt: null,
      reviewState: 'accepted',
    },
  })
}

export async function moduleEnabled(tenantId: string) {
  const records = await prisma.organizationModule.findMany({
    where: { tenantId, module: { in: ['documentation', 'software'] } },
    select: { isEnabled: true },
  })
  // Remove the historical read after the explicit key migration is verified
  // in every environment; either disable must remain subtractive meanwhile.
  return records.every((record) => record.isEnabled)
}

export type EntityRow =
  Awaited<ReturnType<typeof getById>> extends infer T ? NonNullable<T> : never

export async function list(
  tenantId: string,
  projectId: string,
  filters: {
    q?: string
    kind?: string
    reviewState?: string
    parentEntityId?: string | null
    path?: string
    limit: number
    after?: string
  }
) {
  const matchingIds = filters.path
    ? (
        await prisma.softwareBindingLink.findMany({
          where: {
            tenantId,
            projectId,
            ownerType: 'software-entity',
            binding: {
              kind: { in: ['path', 'symbol'] },
              locator: filters.path,
            },
          },
          select: { ownerId: true },
          take: 100,
        })
      ).map((row) => row.ownerId)
    : undefined

  return prisma.softwareEntity.findMany({
    where: {
      tenantId,
      projectId,
      archivedAt: null,
      ...(filters.kind ? { kind: filters.kind } : {}),
      ...(filters.reviewState ? { reviewState: filters.reviewState } : {}),
      ...(filters.parentEntityId !== undefined
        ? { parentEntityId: filters.parentEntityId }
        : {}),
      ...(filters.q
        ? {
            OR: [
              { name: { contains: filters.q, mode: 'insensitive' as const } },
              { key: { contains: filters.q, mode: 'insensitive' as const } },
              { aliases: { has: filters.q } },
            ],
          }
        : {}),
      ...(matchingIds ? { id: { in: matchingIds } } : {}),
    },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    take: filters.limit + 1,
    ...(filters.after ? { cursor: { id: filters.after }, skip: 1 } : {}),
  })
}

export function getById(
  tenantId: string,
  projectId: string,
  id: string,
  transaction: Prisma.TransactionClient = prisma
) {
  return transaction.softwareEntity.findFirst({
    where: { id, tenantId, projectId, archivedAt: null },
  })
}

// Bounded full-catalog read for Docs coverage. Archived entities never
// carry Docs expectations.
export function listAll(tenantId: string, projectId: string, limit: number) {
  return prisma.softwareEntity.findMany({
    where: { tenantId, projectId, archivedAt: null },
    orderBy: [{ key: 'asc' }, { id: 'asc' }],
    take: limit + 1,
  })
}

/** The error entity a project owns for a code (D11), if discovery stored one. */
export function findErrorEntityByCode(
  tenantId: string,
  projectId: string,
  code: string
) {
  return prisma.softwareEntity.findFirst({
    where: {
      tenantId,
      projectId,
      kind: 'error',
      archivedAt: null,
      attributes: { path: ['details', 'code'], equals: code },
    },
    select: { id: true, key: true, lifecycle: true },
    orderBy: { createdAt: 'asc' },
  })
}

/** Live entities per kind, without a limit; removed contracts are not counted. */
export async function countByKind(
  tenantId: string,
  projectId: string
): Promise<Record<string, number>> {
  const rows = await prisma.softwareEntity.groupBy({
    by: ['kind'],
    where: {
      tenantId,
      projectId,
      archivedAt: null,
      lifecycle: { not: 'removed' },
    },
    _count: { _all: true },
  })
  return Object.fromEntries(rows.map((row) => [row.kind, row._count._all]))
}

const DOC_DEPTH_RANK = { stub: 0, outline: 1, documented: 2 } as const

// Doc depth only advances: page creation moves stub → outline, first
// publication moves outline → documented. Never downgrades and never
// overwrites an existing primary docPageId.
export async function setDocDepth(
  tenantId: string,
  projectId: string,
  entityId: string,
  docDepth: 'stub' | 'outline' | 'documented',
  docPageId?: string | null,
  transaction: Prisma.TransactionClient = prisma
) {
  const current = await getById(tenantId, projectId, entityId, transaction)
  if (!current) return null
  const currentRank =
    DOC_DEPTH_RANK[current.docDepth as keyof typeof DOC_DEPTH_RANK] ?? 0
  if (DOC_DEPTH_RANK[docDepth] < currentRank) return current
  const nextDocPageId =
    docPageId != null && docPageId !== '' && !current.docPageId
      ? docPageId
      : undefined
  if (current.docDepth === docDepth && nextDocPageId === undefined)
    return current
  return transaction.softwareEntity.update({
    where: { id: current.id },
    data: {
      docDepth,
      ...(nextDocPageId !== undefined ? { docPageId: nextDocPageId } : {}),
      revision: { increment: 1 },
      updatedAt: BigInt(nowUnixSeconds()),
    },
  })
}

export function getByKey(tenantId: string, projectId: string, key: string) {
  return prisma.softwareEntity.findFirst({
    where: { tenantId, projectId, key, archivedAt: null },
  })
}

export function create(data: Prisma.SoftwareEntityUncheckedCreateInput) {
  return prisma.softwareEntity.create({ data })
}

export async function update(
  tenantId: string,
  projectId: string,
  id: string,
  revision: number,
  data: Prisma.SoftwareEntityUncheckedUpdateManyInput
) {
  const result = await prisma.softwareEntity.updateMany({
    where: { tenantId, projectId, id, revision, archivedAt: null },
    data: { ...data, revision: { increment: 1 } },
  })
  if (result.count === 0) return null
  return getById(tenantId, projectId, id)
}

export function acceptOrRename(
  tenantId: string,
  projectId: string,
  id: string,
  revision: number,
  data: Prisma.SoftwareEntityUncheckedUpdateManyInput
) {
  return update(tenantId, projectId, id, revision, data)
}

export function listRelations(tenantId: string, entityId: string) {
  return prisma.softwareEntityRelation.findMany({
    where: {
      tenantId,
      OR: [{ fromEntityId: entityId }, { toEntityId: entityId }],
    },
    include: {
      fromEntity: {
        select: { id: true, key: true, name: true, projectId: true },
      },
      toEntity: {
        select: { id: true, key: true, name: true, projectId: true },
      },
    },
    orderBy: { createdAt: 'asc' },
  })
}

export function createRelation(
  data: Prisma.SoftwareEntityRelationUncheckedCreateInput
) {
  return prisma.softwareEntityRelation.upsert({
    where: {
      fromEntityId_toEntityId_type: {
        fromEntityId: data.fromEntityId,
        toEntityId: data.toEntityId,
        type: data.type,
      },
    },
    create: data,
    update: { note: data.note, confidence: data.confidence },
  })
}

export function removeRelation(
  tenantId: string,
  projectId: string,
  fromEntityId: string,
  id: string
) {
  return prisma.softwareEntityRelation.deleteMany({
    where: { id, tenantId, fromEntityId, fromEntity: { projectId } },
  })
}

const LINK_PAGE_LIMIT = 100

export function listLinks(tenantId: string, entityId: string) {
  return prisma.softwareEntityLink.findMany({
    where: { tenantId, entityId },
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    take: LINK_PAGE_LIMIT,
  })
}

/** Active Docs pages attached to one entity, bounded. */
export function listEntityDocs(
  tenantId: string,
  projectId: string,
  entityId: string,
  docPageId: string | null
) {
  return docs.listEntityDocs(tenantId, projectId, entityId, docPageId)
}

/**
 * Resolves display titles for linked subjects in at most one query per
 * subject type, scoped to the Project. Unknown or foreign subjects stay
 * unresolved so a link never leaks another Project's title.
 */
export async function resolveLinkTitles(
  tenantId: string,
  projectId: string,
  links: readonly { subjectType: string; subjectId: string }[]
): Promise<Map<string, string>> {
  const ids = (type: string) => [
    ...new Set(
      links.filter((l) => l.subjectType === type).map((l) => l.subjectId)
    ),
  ]
  const titles = new Map<string, string>()
  const [issues, runs, goals, pages] = await Promise.all([
    ids('issue').length
      ? prisma.issue.findMany({
          where: { tenantId, projectId, id: { in: ids('issue') } },
          select: { id: true, identifier: true, title: true },
        })
      : [],
    ids('run').length
      ? prisma.run.findMany({
          where: { tenantId, projectId, id: { in: ids('run') } },
          select: { id: true, number: true, title: true },
        })
      : [],
    ids('goal').length
      ? prisma.goal.findMany({
          where: { tenantId, projectId, id: { in: ids('goal') } },
          select: { id: true, name: true },
        })
      : [],
    ids('docs-page').length
      ? docs.listPageTitles(tenantId, projectId, ids('docs-page'))
      : [],
  ])
  for (const i of issues)
    titles.set(`issue:${i.id}`, `${i.identifier} ${i.title}`)
  for (const r of runs) titles.set(`run:${r.id}`, `Run #${r.number} ${r.title}`)
  for (const g of goals) titles.set(`goal:${g.id}`, g.name)
  for (const d of pages) titles.set(`docs-page:${d.id}`, d.title)
  return titles
}

export function createLink(
  data: Prisma.SoftwareEntityLinkUncheckedCreateInput
) {
  return prisma.softwareEntityLink.upsert({
    where: {
      entityId_subjectType_subjectId_relation: {
        entityId: data.entityId,
        subjectType: data.subjectType,
        subjectId: data.subjectId,
        relation: data.relation,
      },
    },
    create: data,
    update: {},
  })
}

export async function subjectBelongsToProject(
  tenantId: string,
  projectId: string,
  subjectType: string,
  subjectId: string
) {
  const where = { tenantId, projectId, id: subjectId }
  switch (subjectType) {
    case 'issue':
      return Boolean(
        await prisma.issue.findFirst({
          where: { ...where, deletedAt: null },
          select: { id: true },
        })
      )
    case 'run':
      return Boolean(
        await prisma.run.findFirst({
          where,
          select: { id: true },
        })
      )
    case 'goal':
      return Boolean(
        await prisma.goal.findFirst({
          where: { ...where, deletedAt: null },
          select: { id: true },
        })
      )
    case 'docs-page':
      return docs.docsPageExists(tenantId, projectId, subjectId)
    case 'decision':
      return Boolean(
        await prisma.decision.findFirst({
          where: {
            id: subjectId,
            tenantId,
            OR: [{ run: { projectId } }, { plan: { projectId } }],
          },
          select: { id: true },
        })
      )
    case 'report':
      return Boolean(
        await prisma.executionReport.findFirst({
          where: { id: subjectId, tenantId, execution: { run: { projectId } } },
          select: { id: true },
        })
      )
    default:
      return false
  }
}

export async function listBindings(
  tenantId: string,
  projectId: string,
  ownerId: string
) {
  return prisma.softwareBindingLink.findMany({
    where: {
      tenantId,
      projectId,
      ...(await entityBindingOwnerFilter(prisma, { tenantId, projectId }, [
        ownerId,
      ])),
    },
    include: { binding: { include: { repository: true } } },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
  })
}

export function upsertBinding(
  data: Prisma.SoftwareBindingUncheckedCreateInput
) {
  return prisma.softwareBinding.upsert({
    where: {
      tenantId_identityKey: {
        tenantId: data.tenantId,
        identityKey: data.identityKey,
      },
    },
    create: data,
    update: {},
  })
}

export function createBindingLink(
  data: Prisma.SoftwareBindingLinkUncheckedCreateInput
) {
  return prisma.softwareBindingLink.upsert({
    where: {
      ownerType_ownerId_bindingId_role: {
        ownerType: data.ownerType,
        ownerId: data.ownerId,
        bindingId: data.bindingId,
        role: data.role,
      },
    },
    create: data,
    update: {
      label: data.label,
      rangeStart: data.rangeStart,
      rangeEnd: data.rangeEnd,
      evidenceSource: data.evidenceSource,
      confidence: data.confidence,
      verificationState: data.verificationState,
      ...(data.observedRevision !== undefined
        ? { observedRevision: data.observedRevision }
        : {}),
      ...(data.freshness !== undefined ? { freshness: data.freshness } : {}),
      ...(data.freshnessReason !== undefined
        ? { freshnessReason: data.freshnessReason }
        : {}),
      updatedAt: data.updatedAt,
    },
  })
}

export function markEntityDiscoveryBindingsMissing(
  tenantId: string,
  projectId: string,
  entityId: string,
  repositoryId: string | null,
  updatedAt: bigint
) {
  return prisma.softwareBindingLink.updateMany({
    where: {
      tenantId,
      projectId,
      ownerType: 'software-entity',
      ownerId: entityId,
      evidenceSource: 'repository',
      binding: { repositoryId },
    },
    data: {
      freshness: 'needs-review',
      freshnessReason: 'deleted',
      updatedAt,
    },
  })
}

/**
 * Binding links that belong to an entity: its own (`software-entity`) and those
 * of its statements, examples and lifecycle transitions, whose `ownerId` is the
 * statement, example or transition ID. Review, refresh by locator and the stale
 * count must see all of them, or a stale statement binding can never be cleared.
 */
export async function entityBindingOwnerFilter(
  client: Prisma.TransactionClient | typeof prisma,
  scope: { tenantId: string; projectId: string },
  entityIds: string[]
): Promise<Prisma.SoftwareBindingLinkWhereInput> {
  const where = { ...scope, entityId: { in: entityIds } }
  const [statements, examples, transitions] = await Promise.all([
    client.softwareStatement.findMany({
      where: { ...where, archivedAt: null },
      select: { id: true },
    }),
    client.softwareExample.findMany({ where, select: { id: true } }),
    client.lifecycleTransition.findMany({
      where,
      select: { id: true },
    }),
  ])
  return {
    OR: [
      { ownerType: 'software-entity', ownerId: { in: entityIds } },
      { ownerType: 'statement', ownerId: { in: statements.map((r) => r.id) } },
      { ownerType: 'example', ownerId: { in: examples.map((r) => r.id) } },
      {
        ownerType: 'transition',
        ownerId: { in: transitions.map((r) => r.id) },
      },
    ],
  }
}

export async function getBindingLink(
  tenantId: string,
  projectId: string,
  entityId: string,
  linkId: string
) {
  return prisma.softwareBindingLink.findFirst({
    where: {
      id: linkId,
      tenantId,
      projectId,
      ...(await entityBindingOwnerFilter(prisma, { tenantId, projectId }, [
        entityId,
      ])),
    },
  })
}

export function updateBindingLink(
  linkId: string,
  data: Prisma.SoftwareBindingLinkUncheckedUpdateInput
) {
  return prisma.softwareBindingLink.update({ where: { id: linkId }, data })
}

export function withTransaction<T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  return prisma.$transaction(fn, { maxWait: 2_000, timeout: 30_000 })
}

export function findTourIssue(
  tenantId: string,
  projectId: string,
  issueRef: string
) {
  return prisma.issue.findFirst({
    where: {
      tenantId,
      projectId,
      deletedAt: null,
      OR: [{ id: issueRef }, { identifier: issueRef }],
    },
    select: { id: true, identifier: true, title: true, summary: true },
  })
}

export function listTourRuns(
  tenantId: string,
  projectId: string,
  issueId: string
) {
  return prisma.run.findMany({
    where: { tenantId, projectId, issueId },
    orderBy: [{ number: 'desc' }],
    select: {
      id: true,
      number: true,
      status: true,
      docsStatus: true,
      completionSummary: true,
      planId: true,
      planRevisionId: true,
    },
  })
}

export function listTourFinalReports(tenantId: string, runId: string) {
  return prisma.executionReport.findMany({
    where: {
      tenantId,
      execution: { runId },
      status: 'final',
    },
    include: { execution: { select: { role: true } } },
    orderBy: { finalizedAt: 'desc' },
    take: 10,
  })
}

export function listTourDecisions(tenantId: string, runId: string) {
  return prisma.decision.findMany({
    where: { tenantId, runId, status: 'accepted' },
    orderBy: { createdAt: 'asc' },
    take: 16,
  })
}

export function listTourChecks(tenantId: string, runId: string) {
  return prisma.verification.findMany({
    where: { tenantId, runId },
    orderBy: { createdAt: 'asc' },
    take: 10,
    select: { name: true, status: true, summary: true },
  })
}

export function listTourRunEntityLinks(tenantId: string, runId: string) {
  return prisma.softwareEntityLink.findMany({
    where: { tenantId, subjectType: 'run', subjectId: runId },
    include: {
      entity: {
        select: {
          id: true,
          key: true,
          name: true,
          summary: true,
          projectId: true,
        },
      },
    },
    take: 25,
  })
}

export function listTourRunChanges(tenantId: string, runId: string) {
  return prisma.repositoryChange.findMany({
    where: { tenantId, runId },
    include: { changedPaths: { take: 10, select: { path: true } } },
    take: 10,
  })
}

export function listTourDevelopmentLinks(
  tenantId: string,
  issueId: string,
  runId: string
) {
  return prisma.workItemDevelopmentLink.findMany({
    where: {
      tenantId,
      workItemId: issueId,
      OR: [{ runId: runId }, { runId: null }],
    },
    select: { kind: true, url: true, label: true },
    take: 20,
  })
}

export function countEntitiesByKind(tenantId: string, projectId: string) {
  return prisma.softwareEntity.groupBy({
    by: ['kind'],
    where: { tenantId, projectId, archivedAt: null },
    _count: { _all: true },
  })
}

export function listAreaEntities(tenantId: string, projectId: string) {
  return prisma.softwareEntity.findMany({
    where: { tenantId, projectId, kind: 'area', archivedAt: null },
    select: { id: true, key: true, name: true, summary: true },
    orderBy: { name: 'asc' },
    take: 12,
  })
}

export function listRecentRunEntityLinks(tenantId: string, projectId: string) {
  return prisma.softwareEntityLink.findMany({
    where: {
      tenantId,
      entity: { projectId, archivedAt: null },
      subjectType: 'run',
    },
    include: { entity: { select: { id: true, key: true, name: true } } },
    orderBy: { createdAt: 'desc' },
    take: 20,
  })
}

export function countAttentionBindingLinks(
  tenantId: string,
  projectId: string
) {
  return prisma.softwareBindingLink.count({
    where: {
      tenantId,
      projectId,
      freshness: { in: ['possibly-stale', 'needs-review'] },
    },
  })
}

export function countProposedEntities(tenantId: string, projectId: string) {
  return prisma.softwareEntity.count({
    where: { tenantId, projectId, reviewState: 'proposed', archivedAt: null },
  })
}

/**
 * Bindings whose current links all record a deleted target. Historical
 * verification does not prove a target survived a later deletion. These need a
 * maintainer to retarget or remove the binding.
 */
export function countOrphanedBindings(
  tenantId: string,
  projectId: string
): Promise<number> {
  return prisma.$queryRaw<Array<{ orphaned: number }>>`
    SELECT COUNT(*)::int AS orphaned FROM (
      SELECT l.binding_id
      FROM projects_software_binding_links AS l
      WHERE l.tenant_id = ${tenantId}
        AND l.project_id = ${projectId}
      GROUP BY l.binding_id
      HAVING BOOL_AND(l.freshness = 'needs-review'
        AND COALESCE(l.freshness_reason = 'deleted', false))
    ) t
  `.then((rows) => rows[0]?.orphaned ?? 0)
}

export function countAttentionDocRuns(tenantId: string, projectId: string) {
  return prisma.run.count({
    where: {
      tenantId,
      projectId,
      docsStatus: { in: ['needs-attention', 'failing'] },
    },
  })
}

export function findReconcileRun(
  tenantId: string,
  projectId: string,
  runId: string
) {
  return prisma.run.findFirst({
    where: { id: runId, tenantId, projectId },
  })
}

export async function lockReconcileRun(
  tx: Prisma.TransactionClient,
  tenantId: string,
  runId: string
) {
  await tx.$queryRaw(Prisma.sql`
    SELECT id FROM projects_runs
    WHERE tenant_id = ${tenantId} AND id = ${runId} FOR UPDATE
  `)
  return tx.run.findFirst({ where: { tenantId, id: runId } })
}

export function findReconcileExecution(
  tenantId: string,
  runId: string,
  executionId: string
) {
  return prisma.execution.findFirst({
    where: { id: executionId, tenantId, runId },
    select: { id: true },
  })
}

export function findProjectRepositoryLink(
  tenantId: string,
  projectId: string,
  repositoryId: string
) {
  return prisma.projectRepository.findFirst({
    where: { tenantId, projectId, repositoryId },
    select: { id: true },
  })
}

export function resolveEntityReference(
  tenantId: string,
  projectId: string,
  entityRef: string
) {
  return prisma.softwareEntity.findFirst({
    where: {
      tenantId,
      projectId,
      archivedAt: null,
      OR: [{ id: entityRef }, { key: entityRef }],
    },
    select: { id: true, docPageId: true },
  })
}

export function findPriorRepositoryChange(tenantId: string, sourceRef: string) {
  return prisma.repositoryChange.findUnique({
    where: { tenantId_sourceRef: { tenantId, sourceRef } },
    include: {
      changedPaths: { select: { path: true, oldPath: true, status: true } },
    },
  })
}

/**
 * M14 server-known diff: every recorded change for the Run across all
 * sourceRefs. Reconcile resolves impact over recorded ∪ declared paths so
 * an incomplete agent declaration cannot hide Docs impact.
 */
export function listRunRepositoryChanges(tenantId: string, runId: string) {
  return prisma.repositoryChange.findMany({
    where: { tenantId, runId },
    include: {
      changedPaths: { select: { path: true, oldPath: true, status: true } },
    },
    orderBy: { observedAt: 'asc' },
  })
}

export function invalidateObservedBranchChanges(
  tenantId: string,
  repositoryId: string,
  branch: string
) {
  return prisma.repositoryChange.updateMany({
    where: {
      tenantId,
      repositoryId,
      source: 'github-pr',
      sourceRef: { contains: `:${encodeURIComponent(branch)}:` },
    },
    data: { invalidatedAt: BigInt(nowUnixSeconds()) },
  })
}

export function upsertRunEntityLink(
  tx: Prisma.TransactionClient,
  input: {
    linkId: string
    tenantId: string
    entityId: string
    runId: string
    relation: string
    docsStatus: string
    docsReason: string | null
    executionId: string | null
    createdAt: bigint
  }
) {
  return tx.softwareEntityLink.upsert({
    where: {
      entityId_subjectType_subjectId_relation: {
        entityId: input.entityId,
        subjectType: 'run',
        subjectId: input.runId,
        relation: input.relation,
      },
    },
    create: {
      id: input.linkId,
      tenantId: input.tenantId,
      entityId: input.entityId,
      subjectType: 'run',
      subjectId: input.runId,
      relation: input.relation,
      docsStatus: input.docsStatus,
      docsReason: input.docsReason,
      createdByExecutionId: input.executionId,
      createdAt: input.createdAt,
    },
    update: {
      docsStatus: input.docsStatus,
      docsReason: input.docsReason,
    },
  })
}

export async function findBindingLinksByLocator(
  tx: Prisma.TransactionClient,
  input: {
    tenantId: string
    projectId: string
    ownerId: string
    locator: string
  }
) {
  return tx.softwareBindingLink.findMany({
    where: {
      tenantId: input.tenantId,
      projectId: input.projectId,
      ...(await entityBindingOwnerFilter(
        tx,
        { tenantId: input.tenantId, projectId: input.projectId },
        [input.ownerId]
      )),
      binding: { kind: { in: ['path', 'symbol'] }, locator: input.locator },
    },
    select: { id: true, binding: { select: { repositoryId: true } } },
  })
}

export function markBindingLinkVerified(
  tx: Prisma.TransactionClient,
  linkId: string,
  input: {
    observedRevision: string
    verifiedAt: bigint
    verifiedByKind: string
    executionId: string | null
    updatedAt: bigint
  }
) {
  return tx.softwareBindingLink.update({
    where: { id: linkId },
    data: {
      observedRevision: input.observedRevision,
      verifiedAt: input.verifiedAt,
      verifiedByKind: input.verifiedByKind,
      verifiedByExecutionId: input.executionId,
      freshness: 'current',
      freshnessReason: null,
      freshnessRunId: null,
      updatedAt: input.updatedAt,
    },
  })
}

export function findTransactionRepositoryChange(
  tx: Prisma.TransactionClient,
  tenantId: string,
  sourceRef: string
) {
  return tx.repositoryChange.findUnique({
    where: { tenantId_sourceRef: { tenantId, sourceRef } },
    select: { id: true },
  })
}

export function listRepositoryChangesBySourceRefs(
  tenantId: string,
  sourceRefs: string[]
) {
  return prisma.repositoryChange.findMany({
    where: { tenantId, sourceRef: { in: sourceRefs } },
    select: { sourceRef: true, observedAt: true, invalidatedAt: true },
  })
}

export function listRunRepositoryChangesForTransaction(
  tx: Prisma.TransactionClient,
  tenantId: string,
  runId: string
) {
  return tx.repositoryChange.findMany({
    where: { tenantId, runId },
    select: {
      repositoryId: true,
      source: true,
      headRevision: true,
      invalidatedAt: true,
      observedAt: true,
      changedPaths: { select: { path: true, oldPath: true, status: true } },
    },
    orderBy: { observedAt: 'asc' },
  })
}

export function confirmRepositoryChangeObservation(
  tx: Prisma.TransactionClient,
  id: string,
  observedAt: bigint
) {
  return tx.repositoryChange.update({
    where: { id },
    data: { observedAt, invalidatedAt: null },
  })
}

export async function createRepositoryChangeWithPaths(
  tx: Prisma.TransactionClient,
  change: Prisma.RepositoryChangeUncheckedCreateInput,
  paths: Array<
    Omit<Prisma.RepositoryChangedPathUncheckedCreateInput, 'changeId'>
  >
) {
  const created = await tx.repositoryChange.create({ data: change })
  // One insert per change: a commit can touch thousands of paths, and one
  // statement each outlasts the interactive transaction timeout.
  if (paths.length > 0)
    await tx.repositoryChangedPath.createMany({
      data: paths.map((path) => ({ ...path, changeId: created.id })),
    })
  return created
}

export async function replaceRepositoryChangePaths(
  tx: Prisma.TransactionClient,
  id: string,
  changeUpdate: {
    baseRevision?: string | null
    observedAt: bigint
    truncated: boolean
    repositoryId?: string
    runId?: string
    executionId?: string | null
  },
  paths: Array<
    Omit<Prisma.RepositoryChangedPathUncheckedCreateInput, 'changeId'>
  >
) {
  await tx.repositoryChangedPath.deleteMany({ where: { changeId: id } })
  const updated = await tx.repositoryChange.update({
    where: { id },
    data: changeUpdate,
  })
  if (paths.length > 0)
    await tx.repositoryChangedPath.createMany({
      data: paths.map((path) => ({ ...path, changeId: id })),
    })
  return updated
}

export function findBindingLinksForChangedPath(
  tx: Prisma.TransactionClient,
  input: {
    tenantId: string
    projectId: string
    repositoryId: string
    locator: string
  }
) {
  return tx.softwareBindingLink.findMany({
    where: {
      tenantId: input.tenantId,
      projectId: input.projectId,
      binding: {
        repositoryId: input.repositoryId,
        kind: { in: ['path', 'symbol'] },
        locator: input.locator,
      },
    },
    select: {
      id: true,
      verifiedAt: true,
      binding: { select: { id: true, kind: true } },
    },
  })
}

export async function movePathBinding(
  tx: Prisma.TransactionClient,
  bindingId: string,
  linkId: string,
  oldPath: string,
  newPath: string,
  now: bigint
) {
  const binding = await tx.softwareBinding.findUnique({
    where: { id: bindingId },
    select: {
      id: true,
      tenantId: true,
      repositoryId: true,
      kind: true,
      locator: true,
    },
  })
  if (!binding || binding.kind !== 'path') return false
  const owner =
    binding.repositoryId === null
      ? await tx.softwareBindingLink.findFirst({
          where: { id: linkId, bindingId, tenantId: binding.tenantId },
          select: { projectId: true },
        })
      : null
  if (binding.repositoryId === null && !owner) return false
  const identityKey = bindingIdentityKey(
    owner?.projectId ?? '',
    binding.repositoryId,
    'path',
    newPath
  )
  await tx.$queryRaw<Array<{ acquired: number }>>(
    Prisma.sql`WITH binding_lock AS (
      SELECT pg_advisory_xact_lock(hashtext(${binding.tenantId}), hashtext(${identityKey}))
    ) SELECT 1::int AS acquired FROM binding_lock`
  )
  const target = await tx.softwareBinding.findFirst({
    where: {
      tenantId: binding.tenantId,
      repositoryId: binding.repositoryId,
      kind: 'path',
      locator: newPath,
      ...(binding.repositoryId === null
        ? { links: { some: { projectId: owner!.projectId } } }
        : {}),
      id: { not: binding.id },
    },
    select: { id: true },
  })
  if (target) return false
  const identityCollision = await tx.softwareBinding.findUnique({
    where: {
      tenantId_identityKey: { tenantId: binding.tenantId, identityKey },
    },
    select: { id: true },
  })
  if (identityCollision && identityCollision.id !== binding.id) return false
  // Shared bindings may already have moved while processing another owner.
  // Re-read under the identity lock and update only the observed owner's link.
  const current = await tx.softwareBinding.findUnique({
    where: { id: bindingId },
  })
  if (!current || (current.locator !== oldPath && current.locator !== newPath))
    return false
  if (current.locator === oldPath) {
    const moved = await tx.softwareBinding.updateMany({
      where: { id: bindingId, kind: 'path', locator: oldPath },
      data: { locator: newPath, identityKey },
    })
    if (moved.count !== 1) return false
  }
  await tx.softwareBindingLink.updateMany({
    where: { id: linkId, bindingId, tenantId: binding.tenantId },
    data: {
      freshness: 'current',
      freshnessReason: 'path-moved',
      suggestedNewLocator: null,
      freshnessRunId: null,
      updatedAt: now,
    },
  })
  return true
}

export function markBindingLinkStale(
  tx: Prisma.TransactionClient,
  linkId: string,
  input: {
    freshness: string
    reason: string
    runId: string
    suggestedLocator: string | null
    updatedAt: bigint
  }
) {
  return tx.softwareBindingLink.update({
    where: { id: linkId },
    data: {
      freshness: input.freshness,
      freshnessReason: input.reason,
      freshnessRunId: input.runId,
      suggestedNewLocator: input.suggestedLocator,
      updatedAt: input.updatedAt,
    },
  })
}

export function touchRepositoryObserved(
  tx: Prisma.TransactionClient,
  repositoryId: string,
  headRevision: string,
  observedAt: bigint
) {
  return tx.repository.update({
    where: { id: repositoryId },
    data: { lastObservedRevision: headRevision, lastObservedAt: observedAt },
  })
}

export function updateRunDocs(
  tx: Prisma.TransactionClient,
  runId: string,
  input: {
    docsStatus: string
    docsNote: string | null
    publicContractChanged: boolean
    headRevision: string | null
    reconciledAt: bigint
    reconciledByExecutionId: string | null
    reconciliationSourceRef: string
    documentationEvidence: Array<{
      docsRevisionId: string
      pageId: string
      entityId?: string
      obligationId?: string
    }>
    updatedAt: bigint
  }
) {
  return tx.run.update({
    where: { id: runId },
    data: {
      docsStatus: input.docsStatus,
      docsNote: input.docsNote,
      publicContractChanged: input.publicContractChanged,
      headRevision: input.headRevision,
      reconciledAt: input.reconciledAt,
      reconciledByExecutionId: input.reconciledByExecutionId,
      reconciliationSourceRef: input.reconciliationSourceRef,
      documentationEvidence: input.documentationEvidence,
      updatedAt: input.updatedAt,
    },
  })
}

export async function countStaleBindingsForEntities(
  tenantId: string,
  projectId: string,
  entityIds: string[]
) {
  return prisma.softwareBindingLink.count({
    where: {
      tenantId,
      projectId,
      ...(await entityBindingOwnerFilter(
        prisma,
        { tenantId, projectId },
        entityIds
      )),
      freshness: { in: ['possibly-stale', 'needs-review'] },
    },
  })
}

export function listStaleBindingLinkRows(staleBefore: bigint, limit: number) {
  return prisma.softwareBindingLink.findMany({
    where: {
      freshness: { in: ['possibly-stale', 'needs-review'] },
      updatedAt: { lte: staleBefore },
    },
    select: {
      id: true,
      tenantId: true,
      projectId: true,
      bindingId: true,
      freshness: true,
      freshnessReason: true,
      verifiedAt: true,
      updatedAt: true,
    },
    orderBy: { updatedAt: 'asc' },
    take: limit,
  })
}

export function listBindingLinkStateFor(bindingIds: string[]) {
  return prisma.softwareBindingLink.findMany({
    where: { bindingId: { in: bindingIds } },
    select: {
      bindingId: true,
      verifiedAt: true,
      freshness: true,
      freshnessReason: true,
    },
  })
}

export const SYSTEM_MAP_ENTITY_LIMIT = 5000

/** Non-archived Projects, optionally restricted to readable ids and excluding hidden private projects. */
export function listSystemMapProjects(
  tenantId: string,
  restrictTo: ReadonlySet<string> | null,
  excludeIds: readonly string[] = []
) {
  const excluded = new Set(excludeIds)
  const idFilter = restrictTo
    ? { id: { in: [...restrictTo].filter((id) => !excluded.has(id)) } }
    : excludeIds.length > 0
      ? { id: { notIn: [...excludeIds] } }
      : {}
  return prisma.project.findMany({
    where: {
      tenantId,
      archivedAt: null,
      ...idFilter,
    },
    select: { id: true, key: true, name: true },
    orderBy: [{ key: 'asc' }, { id: 'asc' }],
  })
}

const systemMapEntitySelect = {
  id: true,
  projectId: true,
  parentEntityId: true,
  kind: true,
  key: true,
  name: true,
  summary: true,
  docDepth: true,
} as const

/** Applications of the given Projects. Never reads an unlisted Project. */
export function listSystemMapApplications(
  tenantId: string,
  projectIds: string[],
  limit: number
) {
  return prisma.softwareEntity.findMany({
    where: {
      tenantId,
      projectId: { in: projectIds },
      kind: 'application',
      archivedAt: null,
    },
    select: systemMapEntitySelect,
    orderBy: [{ projectId: 'asc' }, { name: 'asc' }, { id: 'asc' }],
    take: limit + 1,
  })
}

/** One level of children below the given parents, in the given Projects. */
export function listSystemMapChildren(
  tenantId: string,
  projectIds: string[],
  parentIds: string[]
) {
  return prisma.softwareEntity.findMany({
    where: {
      tenantId,
      projectId: { in: projectIds },
      parentEntityId: { in: parentIds },
      archivedAt: null,
    },
    select: systemMapEntitySelect,
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    take: SYSTEM_MAP_ENTITY_LIMIT,
  })
}

/** Relations leaving the given entities, with only the target's id and Project. */
export function listSystemMapRelations(
  tenantId: string,
  fromEntityIds: string[],
  limit: number
) {
  return prisma.softwareEntityRelation.findMany({
    where: { tenantId, fromEntityId: { in: fromEntityIds } },
    select: {
      fromEntityId: true,
      type: true,
      toEntity: {
        select: { id: true, projectId: true, archivedAt: true },
      },
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: limit + 1,
  })
}

/** Workflow entities of the given Projects. */
export function listSystemMapWorkflowEntities(
  tenantId: string,
  projectIds: string[]
) {
  return prisma.softwareEntity.findMany({
    where: {
      tenantId,
      projectId: { in: projectIds },
      kind: 'workflow',
      archivedAt: null,
    },
    select: systemMapEntitySelect,
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    take: SYSTEM_MAP_ENTITY_LIMIT,
  })
}

/** Overview and workflow unit pages of the given entities, with their fields section. */
export function listSystemMapUnitPages(
  tenantId: string,
  unitKind: 'overview' | 'workflow',
  entityIds: string[]
) {
  return docs.listSystemMapUnitPages(
    tenantId,
    unitKind,
    entityIds,
    SYSTEM_MAP_ENTITY_LIMIT
  )
}

/**
 * A binding owner under an entity: the entity itself, or one of its statements,
 * examples or lifecycle transitions. Returns null when the owner does not belong
 * to this entity in this project.
 */
export async function resolveBindingOwner(
  tenantId: string,
  projectId: string,
  entityId: string,
  owner: { type: 'statement' | 'example' | 'transition'; id: string }
): Promise<{
  type: 'software-entity' | 'statement' | 'example' | 'transition'
  id: string
} | null> {
  const where = { tenantId, projectId, entityId, id: owner.id }
  const found =
    owner.type === 'statement'
      ? await prisma.softwareStatement.findFirst({
          where: { ...where, archivedAt: null },
          select: { id: true },
        })
      : owner.type === 'example'
        ? await prisma.softwareExample.findFirst({
            where,
            select: { id: true },
          })
        : await prisma.lifecycleTransition.findFirst({
            where,
            select: { id: true },
          })
  return found ? { type: owner.type, id: found.id } : null
}
