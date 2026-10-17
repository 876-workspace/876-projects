import type { Prisma, PrismaClient } from '../../db/generated/prisma/client.js'
import type { prisma as prismaClient } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import {
  WIKI_BODY_SECTION_KEY,
  draftedByOf,
  hasAssociationCovering,
  mintPageIds,
  orderRevisions,
  pickLatestRevision,
  planFieldsOf,
  resolveDocsMode,
  wikiIdAlias,
  type MintedPageIds,
  type WikiAssociationInput,
  type WikiPageInput,
  type WikiPlanMetadataInput,
  type WikiRevisionInput,
} from './wiki-migrate.js'

export interface WikiMigrationReport {
  pagesRead: number
  pagesWritten: number
  revisionsRead: number
  revisionsWritten: number
  snapshotsWritten: number
  associationsRead: number
  linksWritten: number
  derivedLinksWritten: number
  aliasesWritten: number
  navRowsWritten: number
  publicationsWritten: number
  searchWritten: number
  supersessionsRead: number
  supersessionLinksWritten: number
  entityLinksResolved: number
  unattributedRevisions: number
  pagesWithoutRevisions: string[]
  missingCurrentRevisionPages: string[]
  orphanParentPages: string[]
  missingPredecessors: Array<{
    successorWikiId: string
    predecessorWikiId: string
  }>
  invalidEntityLinks: Array<{ wikiPageId: string; targetId: string }>
}

export interface MigrateOptions {
  projectId?: string
  chunkSize?: number
  now?: bigint
}

type Tx = Parameters<Parameters<typeof prismaClient.$transaction>[0]>[0]

export function toPageInput(row: {
  id: string
  tenantId: string
  projectId: string
  slug: string
  title: string
  parentPageId: string | null
  issueId: string | null
  runId: string | null
  kind: string | null
  planStatus: string | null
  planSourceRef: string | null
  planSummary: string | null
  currentRevisionId: string | null
  deletedAt: bigint | null
  createdAt: bigint
  updatedAt: bigint
}): WikiPageInput {
  return row
}

export function toRevisionInput(row: {
  id: string
  tenantId: string
  pageId: string
  title: string
  body: string
  contentFormat: string
  contentJson: Prisma.JsonValue | null
  authorUserId: string | null
  authorExecutionId: string | null
  planStatus: string | null
  planSummary: string | null
  planSourceRef: string | null
  planRevisionNumber: number | null
  createdAt: bigint
}): WikiRevisionInput {
  return { ...row, contentJson: row.contentJson ?? undefined }
}

function emptyReport(): WikiMigrationReport {
  return {
    pagesRead: 0,
    pagesWritten: 0,
    revisionsRead: 0,
    revisionsWritten: 0,
    snapshotsWritten: 0,
    associationsRead: 0,
    linksWritten: 0,
    derivedLinksWritten: 0,
    aliasesWritten: 0,
    navRowsWritten: 0,
    publicationsWritten: 0,
    searchWritten: 0,
    supersessionsRead: 0,
    supersessionLinksWritten: 0,
    entityLinksResolved: 0,
    unattributedRevisions: 0,
    pagesWithoutRevisions: [],
    missingCurrentRevisionPages: [],
    orphanParentPages: [],
    missingPredecessors: [],
    invalidEntityLinks: [],
  }
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size)
    out.push(items.slice(i, i + size))
  return out
}

export async function migrateWikiToDocs(
  prisma: PrismaClient,
  options: MigrateOptions = {}
): Promise<WikiMigrationReport> {
  const chunkSize = options.chunkSize ?? 25
  const report = emptyReport()
  const where = options.projectId ? { projectId: options.projectId } : {}

  const rerunGuard = await prisma.docsAlias.count({
    where: {
      alias: { startsWith: 'wiki:' },
      ...(options.projectId ? { projectId: options.projectId } : {}),
    },
  })
  if (rerunGuard > 0) {
    throw new Error(
      `Wiki migration already ran (${rerunGuard} wiki: aliases present); refusing to duplicate Docs rows`
    )
  }

  const wikiPages = await prisma.wikiPage.findMany({
    where,
    orderBy: { createdAt: 'asc' },
  })
  report.pagesRead = wikiPages.length
  if (wikiPages.length === 0) return report

  const pageIds = wikiPages.map((p) => p.id)
  const [revisions, associations, planMetadata, supersessions] =
    await Promise.all([
      prisma.wikiRevision.findMany({
        where: { pageId: { in: pageIds } },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.wikiPageAssociation.findMany({
        where: { pageId: { in: pageIds } },
      }),
      prisma.wikiPlanMetadata.findMany({ where: { pageId: { in: pageIds } } }),
      prisma.wikiPlanSupersession.findMany({
        where: options.projectId ? { projectId: options.projectId } : {},
      }),
    ])
  report.revisionsRead = revisions.length
  report.associationsRead = associations.length
  report.supersessionsRead = supersessions.length

  const revisionsByPage = new Map<string, typeof revisions>()
  for (const r of revisions) {
    const list = revisionsByPage.get(r.pageId) ?? []
    list.push(r)
    revisionsByPage.set(r.pageId, list)
  }
  const associationsByPage = new Map<string, typeof associations>()
  for (const a of associations) {
    const list = associationsByPage.get(a.pageId) ?? []
    list.push(a)
    associationsByPage.set(a.pageId, list)
  }
  const metaByPage = new Map(planMetadata.map((m) => [m.pageId, m]))

  // Candidate software-entity links must reference live entities (DocsPage.entityId is a FK).
  const entityTargetIds = [
    ...new Set(
      associations
        .filter((a) => a.targetType === 'software-entity')
        .map((a) => a.targetId)
    ),
  ]
  const liveEntities =
    entityTargetIds.length > 0
      ? await prisma.softwareEntity.findMany({
          where: { id: { in: entityTargetIds } },
          select: { id: true },
        })
      : []
  const liveEntityIds = new Set(liveEntities.map((e) => e.id))

  // Mint every id up front so parent/nav/supersession links resolve in pass 2.
  const docsIdByWikiId = new Map<string, string>()
  const navIdByWikiId = new Map<string, string>()
  const mintedByWikiId = new Map<string, MintedPageIds>()
  for (const page of wikiPages) {
    const count = revisionsByPage.get(page.id)?.length ?? 0
    const minted = mintPageIds(count)
    docsIdByWikiId.set(page.id, minted.pageId)
    navIdByWikiId.set(page.id, minted.navId)
    mintedByWikiId.set(page.id, minted)
  }

  const txOptions = { maxWait: 20000, timeout: 120000 }
  for (const pageChunk of chunk(wikiPages, chunkSize)) {
    await prisma.$transaction(async (tx) => {
      const db = tx as Tx
      for (const page of pageChunk) {
        const input = toPageInput(page)
        const minted = mintedByWikiId.get(page.id)
        if (!minted) continue
        const docsPageId = minted.pageId
        const pageRevisions = (revisionsByPage.get(page.id) ?? []).map(
          toRevisionInput
        )
        const pageAssociations: WikiAssociationInput[] = (
          associationsByPage.get(page.id) ?? []
        ).map((a) => ({ ...a }))
        const metaRow = metaByPage.get(page.id) ?? null
        const meta: WikiPlanMetadataInput | null = metaRow
          ? {
              pageId: metaRow.pageId,
              kind: metaRow.kind,
              status: metaRow.status,
              summary: metaRow.summary,
            }
          : null

        const plan = planFieldsOf(input, meta)
        const entityLink = pageAssociations.find(
          (a) => a.targetType === 'software-entity'
        )
        let entityId: string | null = null
        if (entityLink) {
          if (liveEntityIds.has(entityLink.targetId)) {
            entityId = entityLink.targetId
            report.entityLinksResolved += 1
          } else {
            report.invalidEntityLinks.push({
              wikiPageId: page.id,
              targetId: entityLink.targetId,
            })
          }
        }

        const ordered = orderRevisions(pageRevisions)
        const latest = pickLatestRevision(input, pageRevisions)
        if (!latest) report.pagesWithoutRevisions.push(page.id)
        if (
          page.currentRevisionId &&
          !pageRevisions.some((r) => r.id === page.currentRevisionId)
        ) {
          report.missingCurrentRevisionPages.push(page.id)
        }

        await db.docsPage.create({
          data: {
            id: docsPageId,
            tenantId: page.tenantId,
            projectId: page.projectId,
            key: page.slug,
            title: page.title,
            summary: plan.planSummary,
            entityId,
            mode: resolveDocsMode(plan.planKind),
            audience: 'internal',
            visibility: 'internal',
            lifecycle: page.deletedAt !== null ? 'archived' : 'active',
            parentPageId: null,
            navigationOrder: null,
            publishedRevisionId: null,
            planKind: plan.planKind,
            planStatus: plan.planStatus,
            planSourceRef: page.planSourceRef,
            planSummary: plan.planSummary,
            wikiIssueId: page.issueId,
            wikiRunId: page.runId,
            wikiSourceId: page.id,
            wikiCurrentRevisionId: page.currentRevisionId,
            createdAt: page.createdAt,
            updatedAt: page.updatedAt,
          },
        })
        report.pagesWritten += 1

        await db.docsSection.create({
          data: {
            id: minted.sectionId,
            tenantId: page.tenantId,
            projectId: page.projectId,
            pageId: docsPageId,
            key: WIKI_BODY_SECTION_KEY,
            title: page.title,
            order: 0,
            owner: 'authored',
            bodyMarkdown: latest?.body ?? null,
            contentFormat: latest?.contentFormat ?? null,
            contentJson: (latest?.contentJson ?? undefined) as
              Prisma.InputJsonValue | undefined,
            visibility: 'internal',
            version: Math.max(ordered.length, 1),
            createdAt: page.createdAt,
            updatedAt: page.updatedAt,
          },
        })

        let previousDocsRevisionId: string | null = null
        let publishedDocsRevisionId: string | null = null
        ordered.forEach((rev, index) => {
          if (rev.id === latest?.id)
            publishedDocsRevisionId = minted.revisionIds[index] ?? null
        })
        for (let index = 0; index < ordered.length; index += 1) {
          const rev = ordered[index]
          if (!rev) continue
          const docsRevisionId = minted.revisionIds[index]
          if (!docsRevisionId) continue
          const isLatest = rev.id === latest?.id
          const draftedBy = draftedByOf(rev)
          if (!draftedBy.id) report.unattributedRevisions += 1
          await db.docsRevision.create({
            data: {
              id: docsRevisionId,
              tenantId: page.tenantId,
              projectId: page.projectId,
              pageId: docsPageId,
              state: isLatest ? 'published' : 'superseded',
              runId: isLatest ? page.runId : null,
              executionId: rev.authorExecutionId,
              branch: null,
              pullRequestUrl: null,
              baseRevision: previousDocsRevisionId,
              headRevision: null,
              mergeRevision: null,
              draftedByKind: draftedBy.kind,
              draftedById: draftedBy.id,
              wikiSourceRef: rev.id,
              planStatus: rev.planStatus,
              planSummary: rev.planSummary,
              planSourceRef: rev.planSourceRef,
              planRevisionNumber: rev.planRevisionNumber,
              createdAt: rev.createdAt,
              publishedAt: isLatest ? rev.createdAt : null,
            },
          })
          report.revisionsWritten += 1
          const snapshotId = minted.snapshotIds[index]
          if (snapshotId) {
            await db.docsRevisionSection.create({
              data: {
                id: snapshotId,
                revisionId: docsRevisionId,
                sectionId: minted.sectionId,
                key: WIKI_BODY_SECTION_KEY,
                title: rev.title,
                order: 0,
                owner: 'authored',
                bodyMarkdown: rev.body,
                contentFormat: rev.contentFormat,
                contentJson: (rev.contentJson ?? undefined) as
                  Prisma.InputJsonValue | undefined,
                version: index + 1,
              },
            })
            report.snapshotsWritten += 1
          }
          previousDocsRevisionId = docsRevisionId
        }

        if (publishedDocsRevisionId && latest) {
          await db.docsPage.update({
            where: { id: docsPageId },
            data: { publishedRevisionId: publishedDocsRevisionId },
          })
          const draftedBy = draftedByOf(latest)
          await db.docsPublication.create({
            data: {
              id: minted.publicationId,
              tenantId: page.tenantId,
              projectId: page.projectId,
              pageId: docsPageId,
              revisionId: publishedDocsRevisionId,
              visibility: 'internal',
              publishedAt: latest.createdAt,
              publishedByKind: draftedBy.id ? draftedBy.kind : null,
              publishedById: draftedBy.id,
              createdAt: latest.createdAt,
            },
          })
          report.publicationsWritten += 1
        }

        await db.docsAlias.create({
          data: {
            id: minted.aliasId,
            tenantId: page.tenantId,
            projectId: page.projectId,
            alias: wikiIdAlias(page.id),
            pageId: docsPageId,
            createdAt: page.createdAt,
          },
        })
        report.aliasesWritten += 1

        await db.docsNavigation.create({
          data: {
            id: minted.navId,
            tenantId: page.tenantId,
            projectId: page.projectId,
            pageId: docsPageId,
            parentId: null,
            category: plan.planKind,
            order: 0,
          },
        })
        report.navRowsWritten += 1

        if (latest) {
          await db.docsSearchDocument.create({
            data: {
              id: minted.searchId,
              tenantId: page.tenantId,
              projectId: page.projectId,
              pageId: docsPageId,
              sectionId: minted.sectionId,
              title: page.title,
              body: latest.body,
              updatedAt: page.updatedAt,
            },
          })
          report.searchWritten += 1
        }

        for (const assoc of pageAssociations) {
          await db.docsPageLink.create({
            data: {
              id: generateId('docsPageLink'),
              tenantId: assoc.tenantId,
              projectId: assoc.projectId,
              pageId: docsPageId,
              targetType: assoc.targetType,
              targetId: assoc.targetId,
              relation: assoc.relation,
              createdByUserId: assoc.createdByUserId,
              createdByExecutionId: assoc.createdByExecutionId,
              wikiSourceId: assoc.id,
              createdAt: assoc.createdAt,
            },
          })
          report.linksWritten += 1
        }

        // Preserve page-level Issue/Run ownership when no association covers it.
        const derived: Array<{ targetType: string; targetId: string }> = []
        if (
          page.issueId &&
          !hasAssociationCovering(pageAssociations, 'issue', page.issueId)
        ) {
          derived.push({ targetType: 'issue', targetId: page.issueId })
        }
        if (
          page.runId &&
          !hasAssociationCovering(pageAssociations, 'run', page.runId)
        ) {
          derived.push({ targetType: 'run', targetId: page.runId })
        }
        for (const target of derived) {
          await db.docsPageLink.create({
            data: {
              id: generateId('docsPageLink'),
              tenantId: page.tenantId,
              projectId: page.projectId,
              pageId: docsPageId,
              targetType: target.targetType,
              targetId: target.targetId,
              relation: 'references',
              createdByUserId: null,
              createdByExecutionId: null,
              createdAt: page.createdAt,
            },
          })
          report.derivedLinksWritten += 1
        }
      }
    }, txOptions)
  }

  // Pass 2: parent links (page tree + nav tree) now that every Docs id exists.
  const navOrderByParent = new Map<string, number>()
  for (const pageChunk of chunk(wikiPages, chunkSize)) {
    await prisma.$transaction(async (tx) => {
      const db = tx as Tx
      for (const page of pageChunk) {
        const docsPageId = docsIdByWikiId.get(page.id)
        const navId = navIdByWikiId.get(page.id)
        if (!docsPageId || !navId) continue
        if (page.parentPageId) {
          const docsParentId = docsIdByWikiId.get(page.parentPageId)
          const navParentId = navIdByWikiId.get(page.parentPageId)
          if (!docsParentId || !navParentId) {
            report.orphanParentPages.push(page.id)
            continue
          }
          await db.docsPage.update({
            where: { id: docsPageId },
            data: { parentPageId: docsParentId },
          })
          await db.docsNavigation.update({
            where: { id: navId },
            data: { parentId: navParentId },
          })
        }
        const orderKey = page.parentPageId ?? `root:${page.projectId}`
        const order = navOrderByParent.get(orderKey) ?? 0
        navOrderByParent.set(orderKey, order + 1)
        await db.docsNavigation.update({
          where: { id: navId },
          data: { order },
        })
      }
    }, txOptions)
  }

  // Pass 3: plan supersession lineage becomes docs-page links.
  for (const session of supersessions) {
    const successorDocsId = docsIdByWikiId.get(session.successorId)
    if (!successorDocsId) continue
    const successor = wikiPages.find((p) => p.id === session.successorId)
    if (!successor) continue
    for (const predecessorWikiId of session.predecessorIds) {
      const predecessorDocsId = docsIdByWikiId.get(predecessorWikiId)
      if (!predecessorDocsId) {
        report.missingPredecessors.push({
          successorWikiId: session.successorId,
          predecessorWikiId,
        })
        continue
      }
      await prisma.docsPageLink.create({
        data: {
          id: generateId('docsPageLink'),
          tenantId: session.tenantId,
          projectId: session.projectId,
          pageId: successorDocsId,
          targetType: 'docs-page',
          targetId: predecessorDocsId,
          relation: 'supersedes',
          createdByUserId: null,
          createdByExecutionId: null,
          metadata: {
            wikiSupersessionId: session.id,
            targetType: session.targetType,
            targetId: session.targetId,
            reason: session.reason,
            provenance: session.provenance ?? null,
          },
          createdAt: session.createdAt,
        },
      })
      report.supersessionLinksWritten += 1
    }
  }

  return report
}

export interface MigrationValidation {
  wikiPages: number
  docsPages: number
  wikiRevisions: number
  docsRevisions: number
  docsSnapshots: number
  wikiAssociations: number
  docsLinks: number
  docsAliases: number
  contentMismatches: string[]
  pagesMissingPublishedRevision: string[]
  valid: boolean
}

export async function validateDocsMigration(
  prisma: PrismaClient,
  options: { projectId?: string; sampleSize?: number } = {}
): Promise<MigrationValidation> {
  const projectFilter = options.projectId
    ? { projectId: options.projectId }
    : {}
  const [
    wikiPages,
    docsPages,
    wikiRevisions,
    docsRevisions,
    docsSnapshots,
    wikiAssociations,
    docsLinks,
    docsAliases,
  ] = await Promise.all([
    prisma.wikiPage.count({ where: projectFilter }),
    prisma.docsPage.count({ where: projectFilter }),
    prisma.wikiRevision.count(),
    prisma.docsRevision.count({ where: projectFilter }),
    prisma.docsRevisionSection.count(),
    prisma.wikiPageAssociation.count(),
    prisma.docsPageLink.count({ where: projectFilter }),
    prisma.docsAlias.count({
      where: { alias: { startsWith: 'wiki:' }, ...projectFilter },
    }),
  ])

  const sampleSize = options.sampleSize ?? 25
  const sample = await prisma.wikiPage.findMany({
    where: projectFilter,
    orderBy: { updatedAt: 'desc' },
    take: sampleSize,
    include: { revisions: { orderBy: { createdAt: 'desc' }, take: 1 } },
  })
  const contentMismatches: string[] = []
  for (const page of sample) {
    const expected = page.revisions[0]?.body ?? null
    const alias = await prisma.docsAlias.findFirst({
      where: { alias: wikiIdAlias(page.id), ...projectFilter },
    })
    if (!alias) {
      contentMismatches.push(page.id)
      continue
    }
    const section = await prisma.docsSection.findFirst({
      where: { pageId: alias.pageId, key: WIKI_BODY_SECTION_KEY },
    })
    if ((section?.bodyMarkdown ?? null) !== expected)
      contentMismatches.push(page.id)
  }

  const unpublished = await prisma.docsPage.findMany({
    where: { publishedRevisionId: null, ...projectFilter },
    select: { id: true },
  })
  const wikiPagesWithoutRevisions = await prisma.wikiPage.count({
    where: { ...projectFilter, revisions: { none: {} } },
  })

  const valid =
    wikiPages === docsPages &&
    wikiPages === docsAliases &&
    wikiRevisions === docsRevisions &&
    wikiRevisions === docsSnapshots &&
    docsLinks >= wikiAssociations &&
    contentMismatches.length === 0 &&
    unpublished.length === wikiPagesWithoutRevisions

  return {
    wikiPages,
    docsPages,
    wikiRevisions,
    docsRevisions,
    docsSnapshots,
    wikiAssociations,
    docsLinks,
    docsAliases,
    contentMismatches,
    pagesMissingPublishedRevision: unpublished.map((p) => p.id),
    valid,
  }
}
