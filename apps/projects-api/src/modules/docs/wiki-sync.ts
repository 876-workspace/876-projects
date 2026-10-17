import type { PrismaClient } from '../../db/generated/prisma/client.js'
import type { prisma as prismaClient } from '../../db/index.js'
import { prisma } from '../../db/index.js'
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
  type WikiAssociationInput,
  type WikiPlanMetadataInput,
} from './wiki-migrate.js'
import { toPageInput, toRevisionInput } from './wiki-migrate.runner.js'

type Tx = Parameters<Parameters<typeof prismaClient.$transaction>[0]>[0]

export type WikiSyncResult = {
  status: 'synced' | 'deleted' | 'not-found'
  docsPageId: string | null
}

/**
 * M3 dual-write: re-migrate exactly one Wiki page into Docs after a Wiki
 * writer commits. Reads are Docs-backed, so every Wiki write must land in
 * Docs in the same request or it goes invisible. The Docs page id is
 * preserved across syncs so child page links and supersession targets
 * (which reference Docs page ids) keep working.
 */
export async function syncWikiPageToDocs(
  wikiPageId: string,
  client: PrismaClient | Tx = prisma
): Promise<WikiSyncResult> {
  const db = client as Tx
  const page = await db.wikiPage.findUnique({ where: { id: wikiPageId } })
  if (!page) {
    const alias = await db.docsAlias.findFirst({
      where: { alias: wikiIdAlias(wikiPageId) },
    })
    if (!alias) return { status: 'not-found', docsPageId: null }
    // Children cascade; tree refs null out; other pages' supersession
    // targets are plain strings and die with the page like the legacy rows.
    await db.docsPage.delete({ where: { id: alias.pageId } })
    return { status: 'deleted', docsPageId: alias.pageId }
  }

  const [revisionRows, associationRows, metaRow, supersessions] =
    await Promise.all([
      db.wikiRevision.findMany({
        where: { pageId: page.id },
        orderBy: { createdAt: 'asc' },
      }),
      db.wikiPageAssociation.findMany({ where: { pageId: page.id } }),
      db.wikiPlanMetadata.findUnique({ where: { pageId: page.id } }),
      db.wikiPlanSupersession.findMany({
        where: { successorId: page.id },
      }),
    ])
  const input = toPageInput(page)
  const pageRevisions = revisionRows.map(toRevisionInput)
  const pageAssociations: WikiAssociationInput[] = associationRows.map((a) => ({
    ...a,
  }))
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
    const live = await db.softwareEntity.findUnique({
      where: { id: entityLink.targetId },
      select: { id: true },
    })
    if (live) entityId = live.id
  }

  const ordered = orderRevisions(pageRevisions)
  const latest = pickLatestRevision(input, pageRevisions)

  const existingAlias = await db.docsAlias.findFirst({
    where: { alias: wikiIdAlias(page.id) },
  })
  const docsPageId = existingAlias?.pageId ?? generateId('docsPage')
  const minted = mintPageIds(ordered.length)

  let docsParentId: string | null = null
  if (page.parentPageId) {
    const parentAlias = await db.docsAlias.findFirst({
      where: { alias: wikiIdAlias(page.parentPageId) },
    })
    docsParentId = parentAlias?.pageId ?? null
  }

  const pageData = {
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
    parentPageId: docsParentId,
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
  }

  if (existingAlias) {
    await db.docsPage.update({ where: { id: docsPageId }, data: pageData })
    // Rebuild revision history and links from the Wiki source of truth.
    // Snapshots cascade off their revisions.
    await db.docsRevision.deleteMany({ where: { pageId: docsPageId } })
    await db.docsSection.deleteMany({ where: { pageId: docsPageId } })
    await db.docsPublication.deleteMany({ where: { pageId: docsPageId } })
    await db.docsSearchDocument.deleteMany({ where: { pageId: docsPageId } })
    await db.docsPageLink.deleteMany({ where: { pageId: docsPageId } })
  } else {
    await db.docsPage.create({ data: { id: docsPageId, ...pageData } })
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
  }

  const sectionId = minted.sectionId
  await db.docsSection.create({
    data: {
      id: sectionId,
      tenantId: page.tenantId,
      projectId: page.projectId,
      pageId: docsPageId,
      key: WIKI_BODY_SECTION_KEY,
      title: page.title,
      order: 0,
      owner: 'authored',
      bodyMarkdown: latest?.body ?? null,
      contentFormat: latest?.contentFormat ?? null,
      contentJson: latest?.contentJson ?? undefined,
      visibility: 'internal',
      version: Math.max(ordered.length, 1),
      createdAt: page.createdAt,
      updatedAt: page.updatedAt,
    },
  })

  let previousDocsRevisionId: string | null = null
  let publishedDocsRevisionId: string | null = null
  for (let index = 0; index < ordered.length; index += 1) {
    const rev = ordered[index]
    const docsRevisionId = minted.revisionIds[index]
    const snapshotId = minted.snapshotIds[index]
    if (!rev || !docsRevisionId || !snapshotId) continue
    const isLatest = rev.id === latest?.id
    if (isLatest) publishedDocsRevisionId = docsRevisionId
    const draftedBy = draftedByOf(rev)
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
    await db.docsRevisionSection.create({
      data: {
        id: snapshotId,
        revisionId: docsRevisionId,
        sectionId,
        key: WIKI_BODY_SECTION_KEY,
        title: rev.title,
        order: 0,
        owner: 'authored',
        bodyMarkdown: rev.body,
        contentFormat: rev.contentFormat,
        contentJson: rev.contentJson ?? undefined,
        version: index + 1,
      },
    })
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
  }

  const nav = await db.docsNavigation.findUnique({
    where: { pageId: docsPageId },
  })
  let navParentId: string | null = null
  if (docsParentId) {
    const parentNav = await db.docsNavigation.findUnique({
      where: { pageId: docsParentId },
    })
    navParentId = parentNav?.id ?? null
  }
  if (nav) {
    await db.docsNavigation.update({
      where: { id: nav.id },
      data: { parentId: navParentId, category: plan.planKind },
    })
  } else {
    const siblings = await db.docsNavigation.count({
      where: { projectId: page.projectId, parentId: navParentId },
    })
    await db.docsNavigation.create({
      data: {
        id: minted.navId,
        tenantId: page.tenantId,
        projectId: page.projectId,
        pageId: docsPageId,
        parentId: navParentId,
        category: plan.planKind,
        order: siblings,
      },
    })
  }

  if (latest) {
    await db.docsSearchDocument.create({
      data: {
        id: minted.searchId,
        tenantId: page.tenantId,
        projectId: page.projectId,
        pageId: docsPageId,
        sectionId,
        title: page.title,
        body: latest.body,
        updatedAt: page.updatedAt,
      },
    })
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
  }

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
  }

  for (const session of supersessions) {
    const successor = await db.wikiPage.findUnique({
      where: { id: session.successorId },
      select: { id: true },
    })
    if (!successor) continue
    for (const predecessorWikiId of session.predecessorIds) {
      const predecessorAlias = await db.docsAlias.findFirst({
        where: { alias: wikiIdAlias(predecessorWikiId) },
      })
      if (!predecessorAlias) continue
      await db.docsPageLink.create({
        data: {
          id: generateId('docsPageLink'),
          tenantId: session.tenantId,
          projectId: session.projectId,
          pageId: docsPageId,
          targetType: 'docs-page',
          targetId: predecessorAlias.pageId,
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
    }
  }

  return { status: 'synced', docsPageId }
}
