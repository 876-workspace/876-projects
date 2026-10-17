import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import { associationRows } from './docs.plan-associations.repository.js'
import { PLAN_BODY_SECTION_KEY, optionalJson } from './docs.plans.repository.js'

// The run lock precedes the issue lock, matching completion. The issue lock
// serializes first creation as well as later revisions and current-plan choice.
export type WriteIssuePlanResult =
  | {
      status: 'ok'
      page: Prisma.DocsPageGetPayload<Record<string, never>>
      revision: Prisma.DocsRevisionGetPayload<{
        include: { sections: true }
      }>
      revisionCount: number
    }
  | { status: 'conflict'; currentRevisionId: string | null }
  | { status: 'run-closed' }
  | { status: 'primary-plan'; pageId: string }

export async function writeIssuePlan(params: {
  tenantId: string
  projectId: string
  issueId: string
  slug: string
  runId?: string | null
  title?: string
  bodyMarkdown: string
  contentFormat?: string
  contentJson?: unknown
  expectedRevisionId?: string | null
  status: string
  summary?: string | null
  sourceRef?: string | null
  createdByUserId?: string | null
  createdByExecutionId?: string | null
  timestamp: bigint
}): Promise<WriteIssuePlanResult> {
  return prisma.$transaction(async (tx) => {
    if (params.runId) {
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM projects_runs WHERE tenant_id = ${params.tenantId} AND id = ${params.runId} FOR UPDATE`
      )
      const run = await tx.run.findFirst({
        where: {
          id: params.runId,
          tenantId: params.tenantId,
          issueId: params.issueId,
        },
      })
      if (!run || ['completed', 'failed', 'canceled'].includes(run.status))
        return { status: 'run-closed' } as const
    }
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM projects_issues WHERE tenant_id = ${params.tenantId} AND id = ${params.issueId} FOR UPDATE`
    )
    const primary = await tx.docsPageLink.findFirst({
      where: {
        tenantId: params.tenantId,
        projectId: params.projectId,
        targetType: 'issue',
        targetId: params.issueId,
        relation: 'primary_plan',
      },
    })
    if (primary) {
      const selected = await tx.docsPage.findFirst({
        where: {
          tenantId: params.tenantId,
          projectId: params.projectId,
          id: primary.pageId,
          lifecycle: { not: 'archived' },
        },
      })
      if (selected?.planKind !== 'issue-plan')
        return { status: 'primary-plan', pageId: primary.pageId } as const
    }
    const pages = await tx.docsPage.findMany({
      where: {
        tenantId: params.tenantId,
        projectId: params.projectId,
        planKind: 'issue-plan',
        lifecycle: { not: 'archived' },
        links: {
          some: {
            tenantId: params.tenantId,
            targetType: 'issue',
            targetId: params.issueId,
            relation: 'plans',
          },
        },
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    })
    const current =
      pages.find((page) => page.id === primary?.pageId) ??
      pages.find(
        (page) => params.sourceRef && page.planSourceRef === params.sourceRef
      ) ??
      pages.find((page) => page.planStatus === 'active') ??
      pages.find((page) => page.planStatus === 'completed') ??
      pages.find((page) => page.planStatus === null) ??
      pages[0]
    if (current && params.expectedRevisionId !== current.publishedRevisionId) {
      return {
        status: 'conflict',
        currentRevisionId: current.publishedRevisionId,
      } as const
    }
    const previous = current?.publishedRevisionId
      ? await tx.docsRevision.findFirst({
          where: {
            id: current.publishedRevisionId,
            tenantId: params.tenantId,
          },
          include: { sections: true },
        })
      : null
    const previousSnapshot = previous?.sections.find(
      (section) => section.key === PLAN_BODY_SECTION_KEY
    )
    const title = params.title ?? current?.title ?? 'Plan'
    const summary =
      params.summary !== undefined
        ? params.summary
        : (current?.planSummary ?? null)
    const sourceRef =
      params.sourceRef !== undefined
        ? params.sourceRef
        : (current?.planSourceRef ?? null)
    if (params.status === 'active')
      await tx.docsPage.updateMany({
        where: {
          tenantId: params.tenantId,
          planKind: 'issue-plan',
          planStatus: 'active',
          id: { not: current?.id ?? '' },
          links: {
            some: {
              tenantId: params.tenantId,
              targetType: 'issue',
              targetId: params.issueId,
              relation: 'plans',
            },
          },
        },
        data: {
          planStatus: 'superseded',
          updatedAt: params.timestamp,
        },
      })
    const data = {
      title,
      planStatus: params.status,
      planSummary: summary,
      planSourceRef: sourceRef,
      updatedAt: params.timestamp,
    }
    let sectionId: string
    let sectionVersion: number
    const page = current
      ? await tx.docsPage.update({ where: { id: current.id }, data })
      : await tx.docsPage.create({
          data: {
            ...data,
            id: generateId('docsPage'),
            tenantId: params.tenantId,
            projectId: params.projectId,
            key: params.slug,
            summary,
            mode: 'overview',
            audience: 'internal',
            visibility: 'internal',
            lifecycle: 'active',
            entityId: null,
            parentPageId: null,
            navigationOrder: null,
            planKind: 'issue-plan',
            publishedRevisionId: null,
            createdAt: params.timestamp,
          },
        })
    if (current) {
      const section = await tx.docsSection.findFirst({
        where: {
          tenantId: params.tenantId,
          pageId: page.id,
          key: PLAN_BODY_SECTION_KEY,
        },
      })
      if (!section) throw new Error('Plan page is missing its body section.')
      sectionId = section.id
      sectionVersion = section.version
    } else {
      sectionId = generateId('docsSection')
      sectionVersion = 0
      await tx.docsSection.create({
        data: {
          id: sectionId,
          tenantId: params.tenantId,
          projectId: params.projectId,
          pageId: page.id,
          key: PLAN_BODY_SECTION_KEY,
          title,
          order: 0,
          owner: 'authored',
          bodyMarkdown: params.bodyMarkdown,
          contentFormat: params.contentFormat ?? 'markdown',
          ...optionalJson(params.contentJson),
          visibility: 'internal',
          version: 1,
          createdAt: params.timestamp,
          updatedAt: params.timestamp,
        },
      })
      sectionVersion = 0
    }
    await tx.docsPageLink.createMany({
      data: associationRows(
        page,
        [{ targetType: 'issue', targetId: params.issueId, relation: 'plans' }],
        params.timestamp,
        params.createdByUserId ?? undefined,
        params.createdByExecutionId ?? undefined
      ),
      skipDuplicates: true,
    })
    const contentFormat = params.contentFormat ?? 'markdown'
    const contentJson =
      params.contentJson === undefined ? null : params.contentJson
    const changed =
      !previous ||
      !previousSnapshot ||
      previousSnapshot.bodyMarkdown !== params.bodyMarkdown ||
      previousSnapshot.title !== title ||
      (previous.planStatus ?? null) !== params.status ||
      (previous.planSummary ?? null) !== summary ||
      (previous.planSourceRef ?? null) !== sourceRef ||
      previousSnapshot.contentFormat !== contentFormat ||
      JSON.stringify(previousSnapshot.contentJson ?? null) !==
        JSON.stringify(contentJson)
    const count = await tx.docsRevision.count({
      where: { pageId: page.id, tenantId: params.tenantId },
    })
    let revision = previous
    if (changed) {
      // Fresh pages already carry the final section content; existing pages
      // advance the live row alongside the new revision snapshot.
      const nextVersion = sectionVersion + 1
      if (current)
        await tx.docsSection.update({
          where: { id: sectionId },
          data: {
            title,
            bodyMarkdown: params.bodyMarkdown,
            contentFormat,
            ...(contentJson === null
              ? { contentJson: Prisma.JsonNull }
              : { contentJson: contentJson as Prisma.InputJsonValue }),
            version: nextVersion,
            updatedAt: params.timestamp,
          },
        })
      const revisionId = generateId('docsRevision')
      if (current?.publishedRevisionId)
        await tx.docsRevision.updateMany({
          where: {
            id: current.publishedRevisionId,
            tenantId: params.tenantId,
            state: 'published',
          },
          data: { state: 'superseded' },
        })
      revision = await tx.docsRevision.create({
        data: {
          id: revisionId,
          tenantId: params.tenantId,
          projectId: params.projectId,
          pageId: page.id,
          state: 'published',
          runId: null,
          executionId: null,
          draftedByKind: params.createdByExecutionId ? 'execution' : 'user',
          draftedById:
            params.createdByExecutionId ?? params.createdByUserId ?? null,
          planRevisionNumber: count + 1,
          planStatus: params.status,
          planSummary: summary,
          planSourceRef: sourceRef,
          createdAt: params.timestamp,
          publishedAt: params.timestamp,
          sections: {
            create: {
              id: generateId('docsRevisionSection'),
              sectionId,
              key: PLAN_BODY_SECTION_KEY,
              title,
              order: 0,
              owner: 'authored',
              bodyMarkdown: params.bodyMarkdown,
              contentFormat,
              ...optionalJson(contentJson),
              version: nextVersion,
            },
          },
        },
        include: { sections: true },
      })
      await tx.docsPublication.create({
        data: {
          id: generateId('docsPublication'),
          tenantId: params.tenantId,
          projectId: params.projectId,
          pageId: page.id,
          revisionId,
          visibility: 'internal',
          publishedAt: params.timestamp,
          publishedByKind: params.createdByExecutionId ? 'execution' : 'user',
          publishedById:
            params.createdByExecutionId ?? params.createdByUserId ?? null,
          createdAt: params.timestamp,
        },
      })
    }
    const settledPage =
      changed && revision
        ? await tx.docsPage.update({
            where: { id: page.id },
            data: { publishedRevisionId: revision.id },
          })
        : page
    if (params.runId && revision)
      await tx.run.update({
        where: { id: params.runId, tenantId: params.tenantId },
        data: {
          planPageId: page.id,
          planRevisionId: revision.id,
          updatedAt: params.timestamp,
        },
      })
    if (!revision) throw new Error('Canonical plan write lost its revision.')
    return {
      status: 'ok',
      page: settledPage,
      revision,
      revisionCount: changed ? count + 1 : count,
    } as const
  })
}
