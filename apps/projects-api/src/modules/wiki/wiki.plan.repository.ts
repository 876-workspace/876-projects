import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import { associationRows } from './wiki.associations.repository.js'
import { optionalJson } from './wiki.repository.js'

// The run lock precedes the issue lock, matching completion. The issue lock
// serializes first creation as well as later revisions and current-plan choice.
export type WriteIssuePlanResult =
  | {
      status: 'ok'
      page: Prisma.WikiPageGetPayload<Record<string, never>>
      revision: Prisma.WikiRevisionGetPayload<Record<string, never>>
      revisionCount: number
    }
  | { status: 'conflict'; currentRevisionId: string | null }
  | { status: 'run-closed' }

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
  contentSchemaVersion?: number | null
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
        Prisma.sql`SELECT id FROM projects_implementation_runs WHERE tenant_id = ${params.tenantId} AND id = ${params.runId} FOR UPDATE`
      )
      const run = await tx.implementationRun.findFirst({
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
    const pages = await tx.wikiPage.findMany({
      where: {
        tenantId: params.tenantId,
        projectId: params.projectId,
        issueId: params.issueId,
        kind: 'implementation-plan',
        deletedAt: null,
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    })
    const current =
      pages.find(
        (page) =>
          params.sourceRef &&
          page.implementationPlanSourceRef === params.sourceRef
      ) ??
      pages.find((page) => page.implementationPlanStatus === 'active') ??
      pages.find((page) => page.implementationPlanStatus === 'completed') ??
      pages.find((page) => page.implementationPlanStatus === null) ??
      pages[0]
    if (current && params.expectedRevisionId !== current.currentRevisionId) {
      return {
        status: 'conflict',
        currentRevisionId: current.currentRevisionId,
      } as const
    }
    const previous = current
      ? await tx.wikiRevision.findFirst({
          where: { pageId: current.id, tenantId: params.tenantId },
          orderBy: [
            { planRevisionNumber: { sort: 'desc', nulls: 'last' } },
            { createdAt: 'desc' },
            { id: 'desc' },
          ],
        })
      : null
    const title = params.title ?? current?.title ?? 'Implementation plan'
    const summary =
      params.summary !== undefined
        ? params.summary
        : (current?.implementationPlanSummary ?? null)
    const sourceRef =
      params.sourceRef !== undefined
        ? params.sourceRef
        : (current?.implementationPlanSourceRef ?? null)
    if (params.status === 'active')
      await tx.wikiPage.updateMany({
        where: {
          tenantId: params.tenantId,
          issueId: params.issueId,
          kind: 'implementation-plan',
          implementationPlanStatus: 'active',
          id: { not: current?.id ?? '' },
        },
        data: {
          implementationPlanStatus: 'superseded',
          updatedAt: params.timestamp,
        },
      })
    const data = {
      title,
      implementationRunId: null,
      implementationPlanStatus: params.status,
      implementationPlanSummary: summary,
      implementationPlanSourceRef: sourceRef,
      updatedAt: params.timestamp,
    }
    const page = current
      ? await tx.wikiPage.update({ where: { id: current.id }, data })
      : await tx.wikiPage.create({
          data: {
            ...data,
            id: generateId('wikiPage'),
            tenantId: params.tenantId,
            projectId: params.projectId,
            issueId: params.issueId,
            slug: params.slug,
            kind: 'implementation-plan',
            createdAt: params.timestamp,
          },
        })
    await tx.wikiPageAssociation.createMany({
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
    const contentSchemaVersion = params.contentSchemaVersion ?? null
    const changed =
      !previous ||
      previous.body !== params.bodyMarkdown ||
      previous.title !== title ||
      previous.planStatus !== params.status ||
      previous.planSummary !== summary ||
      previous.planSourceRef !== sourceRef ||
      previous.contentFormat !== contentFormat ||
      JSON.stringify(previous.contentJson ?? null) !==
        JSON.stringify(contentJson)
    const count = await tx.wikiRevision.count({ where: { pageId: page.id } })
    const revision = changed
      ? await tx.wikiRevision.create({
          data: {
            id: generateId('wikiRevision'),
            tenantId: params.tenantId,
            pageId: page.id,
            title,
            body: params.bodyMarkdown,
            contentFormat,
            ...optionalJson(contentJson),
            contentSchemaVersion,
            authorUserId: params.createdByUserId ?? null,
            authorExecutionId: params.createdByExecutionId ?? null,
            planRevisionNumber: count + 1,
            planStatus: params.status,
            planSummary: summary,
            planSourceRef: sourceRef,
            createdAt: params.timestamp,
          },
        })
      : previous
    const settledPage =
      changed && revision
        ? await tx.wikiPage.update({
            where: { id: page.id },
            data: { currentRevisionId: revision.id },
          })
        : page
    if (params.runId && revision)
      await tx.implementationRun.update({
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
