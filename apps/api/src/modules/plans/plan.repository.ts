import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import { associationRows } from './plan-associations.repository.js'
import { optionalJson } from './plans.repository.js'
import type { ProjectsError } from '../../http/errors.js'
import type { ResolvedPlanContent } from './plans.content.js'

// The run lock precedes the issue lock, matching completion. The issue lock
// serializes first creation as well as later revisions and current-plan choice.
export type WriteIssuePlanResult =
  | {
      status: 'ok'
      page: Prisma.PlanGetPayload<Record<string, never>>
      revision: Prisma.PlanRevisionGetPayload<Record<string, never>>
      revisionCount: number
    }
  | { status: 'conflict'; currentRevisionId: string | null }
  | { status: 'run-closed' }
  | { status: 'completed-run' }
  | { status: 'primary-plan'; planId: string }
  | { status: 'invalid'; error: ProjectsError }
  | { status: 'dry-run'; content: ResolvedPlanContent }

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
  dryRun?: boolean
  prepareContent?: (
    previous: { contentFormat: string; contentJson: unknown } | null
  ) => Promise<
    | { data: ResolvedPlanContent; error: null }
    | { data: null; error: ProjectsError }
  >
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
    const primary = await tx.planAssociation.findFirst({
      where: {
        tenantId: params.tenantId,
        projectId: params.projectId,
        targetType: 'issue',
        targetId: params.issueId,
        relation: 'primary_plan',
      },
    })
    if (primary) {
      const selected = await tx.plan.findFirst({
        where: {
          tenantId: params.tenantId,
          projectId: params.projectId,
          id: primary.planId,
        },
      })
      if (selected?.kind !== 'issue-plan')
        return { status: 'primary-plan', planId: primary.planId } as const
    }
    const plans = await tx.plan.findMany({
      where: {
        tenantId: params.tenantId,
        projectId: params.projectId,
        kind: 'issue-plan',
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
      plans.find((plan) => plan.id === primary?.planId) ??
      plans.find(
        (plan) => params.sourceRef && plan.sourceRef === params.sourceRef
      ) ??
      plans.find((plan) => plan.status === 'active') ??
      plans.find((plan) => plan.status === 'completed') ??
      plans[0]
    if (current) {
      if (current.status === 'completed')
        return { status: 'completed-run' } as const
      const completedRun = await tx.run.findFirst({
        where: {
          tenantId: params.tenantId,
          planId: current.id,
          status: 'completed',
        },
        select: { id: true },
      })
      if (completedRun) return { status: 'completed-run' } as const
    }
    if (
      (current && params.expectedRevisionId !== current.currentRevisionId) ||
      (!current && params.expectedRevisionId)
    ) {
      return {
        status: 'conflict',
        currentRevisionId: current?.currentRevisionId ?? null,
      } as const
    }
    const previous = current?.currentRevisionId
      ? await tx.planRevision.findFirst({
          where: {
            id: current.currentRevisionId,
            tenantId: params.tenantId,
          },
        })
      : null
    if (params.prepareContent) {
      const prepared = await params.prepareContent(previous)
      if (prepared.error)
        return { status: 'invalid', error: prepared.error } as const
      if (params.dryRun)
        return { status: 'dry-run', content: prepared.data } as const
      params = {
        ...params,
        bodyMarkdown: prepared.data.body,
        contentFormat: prepared.data.format,
        contentJson:
          prepared.data.format === 'richdoc' ? prepared.data.doc : undefined,
      }
    }
    const title = params.title ?? current?.title ?? 'Plan'
    const summary =
      params.summary !== undefined ? params.summary : (current?.summary ?? null)
    const sourceRef =
      params.sourceRef !== undefined
        ? params.sourceRef
        : (current?.sourceRef ?? null)
    if (params.status === 'active')
      await tx.plan.updateMany({
        where: {
          tenantId: params.tenantId,
          kind: 'issue-plan',
          status: 'active',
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
          status: 'superseded',
          updatedAt: params.timestamp,
        },
      })
    const data = {
      title,
      status: params.status,
      summary,
      sourceRef,
      updatedAt: params.timestamp,
    }
    const page = current
      ? await tx.plan.update({ where: { id: current.id }, data })
      : await tx.plan.create({
          data: {
            ...data,
            id: generateId('plan'),
            tenantId: params.tenantId,
            projectId: params.projectId,
            key: params.slug,
            kind: 'issue-plan',
            currentRevisionId: null,
            createdAt: params.timestamp,
          },
        })
    await tx.planAssociation.createMany({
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
      previous.bodyMarkdown !== params.bodyMarkdown ||
      previous.title !== title ||
      (previous.status ?? null) !== params.status ||
      (previous.summary ?? null) !== summary ||
      (previous.sourceRef ?? null) !== sourceRef ||
      previous.contentFormat !== contentFormat ||
      JSON.stringify(previous.contentJson ?? null) !==
        JSON.stringify(contentJson)
    const count = await tx.planRevision.count({
      where: { planId: page.id, tenantId: params.tenantId },
    })
    let revision = previous
    if (changed) {
      const revisionId = generateId('planRevision')
      revision = await tx.planRevision.create({
        data: {
          id: revisionId,
          tenantId: params.tenantId,
          projectId: params.projectId,
          planId: page.id,
          number: count + 1,
          title,
          bodyMarkdown: params.bodyMarkdown,
          contentFormat,
          ...optionalJson(contentJson),
          status: params.status,
          summary,
          sourceRef,
          draftedByKind: params.createdByExecutionId ? 'execution' : 'user',
          draftedById:
            params.createdByExecutionId ?? params.createdByUserId ?? null,
          createdAt: params.timestamp,
        },
      })
    }
    const settledPage =
      changed && revision
        ? await tx.plan.update({
            where: { id: page.id },
            data: { currentRevisionId: revision.id },
          })
        : page
    if (params.runId && revision)
      await tx.run.update({
        where: { id: params.runId, tenantId: params.tenantId },
        data: {
          planId: page.id,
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
