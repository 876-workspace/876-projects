import { plansQuerySchema, type PlansQuery } from '@876/projects/contracts'
import type { z } from 'zod'
import { Prisma } from '../../db/generated/prisma/client.js'
import type {
  planCreateSchema,
  planUpdateSchema,
} from '@876/projects/contracts'
import { prisma } from '../../db/index.js'
import { optionalJson } from './wiki.repository.js'
import { generateId } from '../../platform/ids.js'
import {
  associationRows,
  validateAssociationTargets,
} from './wiki.associations.repository.js'

export async function listPlans(
  tenantId: string,
  projectId: string,
  query: PlansQuery
) {
  const { status, kind, milestoneId, limit, starting_after } =
    plansQuerySchema.parse(query)
  return prisma.wikiPage.findMany({
    where: {
      tenantId,
      projectId,
      deletedAt: null,
      ...(milestoneId
        ? {
            associations: {
              some: {
                tenantId,
                projectId,
                targetType: 'milestone',
                targetId: milestoneId,
              },
            },
          }
        : {}),
      OR: [
        ...(!kind || kind !== 'implementation'
          ? [
              {
                kind: 'plan',
                planMetadata: {
                  is: {
                    ...(status ? { status } : {}),
                    ...(kind ? { kind } : {}),
                  },
                },
              },
            ]
          : []),
        ...(!kind || kind === 'implementation'
          ? [
              {
                kind: 'issue-plan',
                ...(status === 'active'
                  ? {
                      OR: [{ planStatus: 'active' }, { planStatus: null }],
                    }
                  : status
                    ? { planStatus: status }
                    : {}),
              },
            ]
          : []),
      ],
    },
    include: { planMetadata: true, _count: { select: { revisions: true } } },
    cursor: starting_after ? { id: starting_after } : undefined,
    skip: starting_after ? 1 : 0,
    take: limit + 1,
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
  })
}

/**
 * Batch the current-revision content format for listed pages through the
 * `current_revision_id` pointer. One bounded query; pages without a current
 * revision read as Markdown.
 */
export async function currentRevisionFormats(
  tenantId: string,
  revisionIds: string[]
): Promise<Map<string, string>> {
  if (revisionIds.length === 0) return new Map()
  const rows = await prisma.wikiRevision.findMany({
    where: { tenantId, id: { in: revisionIds } },
    select: { id: true, contentFormat: true },
  })
  return new Map(rows.map((row) => [row.id, row.contentFormat]))
}

export async function planContext(
  tenantId: string,
  projectId: string,
  pageId: string
) {
  const [metadata, pinnedRuns] = await Promise.all([
    prisma.wikiPlanMetadata.findUnique({ where: { pageId } }),
    prisma.run.findMany({
      where: { tenantId, projectId, planPageId: pageId },
      select: { id: true, planRevisionId: true },
      take: 100,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    }),
  ])
  return { metadata, pinnedRuns }
}

export async function planHistory(
  tenantId: string,
  pageId: string,
  query: { limit: number; starting_after?: string }
) {
  return prisma.wikiRevision.findMany({
    where: { tenantId, pageId },
    select: {
      id: true,
      pageId: true,
      title: true,
      authorUserId: true,
      authorExecutionId: true,
      createdAt: true,
    },
    orderBy: [
      { planRevisionNumber: { sort: 'desc', nulls: 'last' } },
      { createdAt: 'desc' },
      { id: 'desc' },
    ],
    take: query.limit + 1,
    ...(query.starting_after
      ? { cursor: { id: query.starting_after }, skip: 1 }
      : {}),
  })
}

export async function associationTitles(
  tenantId: string,
  projectId: string,
  links: { targetType: string; targetId: string }[]
) {
  const ids = (type: string) =>
    links
      .filter((link) => link.targetType === type)
      .map((link) => link.targetId)
  const [issues, milestones, runs, captures, projects] = await Promise.all([
    prisma.issue.findMany({
      where: { tenantId, projectId, id: { in: ids('issue') }, deletedAt: null },
      select: { id: true, title: true },
    }),
    prisma.milestone.findMany({
      where: {
        tenantId,
        projectId,
        id: { in: ids('milestone') },
        deletedAt: null,
      },
      select: { id: true, name: true },
    }),
    prisma.run.findMany({
      where: { tenantId, projectId, id: { in: ids('run') } },
      select: { id: true, title: true },
    }),
    prisma.capture.findMany({
      where: {
        tenantId,
        id: { in: ids('capture') },
        OR: [{ projectId }, { projectId: null }],
      },
      select: { id: true, title: true },
    }),
    prisma.project.findMany({
      where: { tenantId, id: projectId },
      select: { id: true, name: true },
    }),
  ])
  return new Map([
    ...issues.map((row) => [row.id, row.title] as const),
    ...milestones.map((row) => [row.id, row.name] as const),
    ...runs.map((row) => [row.id, row.title] as const),
    ...captures.map((row) => [row.id, row.title] as const),
    ...projects.map((row) => [row.id, row.name] as const),
  ])
}

export async function createPlan(
  tenantId: string,
  projectId: string,
  input: z.output<typeof planCreateSchema> & ResolvedPlanContent,
  timestamp: bigint,
  captureId?: string
) {
  return prisma.$transaction(async (tx) => {
    if (input.associations.some((link) => link.relation === 'primary_plan'))
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM projects_projects WHERE id = ${projectId} AND tenant_id = ${tenantId} FOR UPDATE`
      )
    if (captureId) {
      const capture = await tx.capture.findFirst({
        where: {
          id: captureId,
          tenantId,
          status: 'inbox',
          OR: [{ projectId }, { projectId: null }],
        },
      })
      if (!capture)
        return {
          error:
            'The Capture must be in the inbox and belong to this tenant and Project.',
          pageId: null,
        }
      input = {
        ...input,
        title: capture.title,
        body: capture.body || capture.title,
        associations: [
          {
            targetType: 'capture',
            targetId: captureId,
            relation: 'originated-from',
          },
        ],
      }
    }
    const invalid = await validateAssociationTargets(
      tx,
      tenantId,
      projectId,
      input.associations
    )
    if (invalid) return { error: invalid, pageId: null }
    if (captureId) {
      const claim = await tx.capture.updateMany({
        where: {
          id: captureId,
          tenantId,
          status: 'inbox',
          OR: [{ projectId }, { projectId: null }],
        },
        data: { status: 'promoted', projectId, updatedAt: timestamp },
      })
      if (claim.count !== 1)
        return {
          error: 'This Capture has already been promoted.',
          pageId: null,
        }
    }
    const id = generateId('wikiPage')
    const revisionId = generateId('wikiRevision')
    // Capture promotion always carries Markdown; any caller-supplied rich
    // triple is reset to the Markdown projection of the captured body.
    const content: ResolvedPlanContent = captureId
      ? {
          body: input.body,
          contentFormat: 'markdown',
          contentJson: null,
          contentSchemaVersion: null,
        }
      : {
          body: input.body,
          contentFormat: input.contentFormat,
          contentJson: input.contentJson,
          contentSchemaVersion: input.contentSchemaVersion,
        }
    const issueLinks = input.associations.filter(
      (link) => link.targetType === 'issue' && link.relation === 'plans'
    )
    const runLinks = input.associations.filter(
      (link) => link.targetType === 'run' && link.relation === 'documents'
    )
    await tx.wikiPage.create({
      data: {
        id,
        tenantId,
        projectId,
        title: input.title,
        slug: `plan-${id}`,
        kind: 'plan',
        currentRevisionId: revisionId,
        createdAt: timestamp,
        updatedAt: timestamp,
        issueId: issueLinks.length === 1 ? issueLinks[0]!.targetId : null,
        runId: runLinks.length === 1 ? runLinks[0]!.targetId : null,
        planMetadata: {
          create: {
            kind: input.kind,
            status: input.status,
            summary: input.summary ?? null,
          },
        },
        revisions: {
          create: {
            id: revisionId,
            tenantId,
            title: input.title,
            body: content.body,
            contentFormat: content.contentFormat,
            ...optionalJson(content.contentJson),
            contentSchemaVersion: content.contentSchemaVersion,
            authorUserId: input.authorUserId ?? null,
            authorExecutionId: input.authorExecutionId ?? null,
            planRevisionNumber: 1,
            planStatus: input.status,
            planSummary: input.summary ?? null,
            createdAt: timestamp,
          },
        },
      },
    })
    await tx.wikiPageAssociation.createMany({
      data: associationRows(
        { id, tenantId, projectId },
        input.associations,
        timestamp,
        input.authorUserId,
        input.authorExecutionId
      ),
    })
    return { error: null, pageId: id }
  })
}

export type UpdatePlanResult =
  | { status: 'ok' }
  | { status: 'conflict'; currentRevisionId: string | null }
  | { status: 'not-found' }

export type ResolvedPlanContent = {
  body: string
  contentFormat: string
  contentJson: unknown
  contentSchemaVersion: number | null
}

export async function updatePlan(
  tenantId: string,
  projectId: string,
  pageId: string,
  input: z.output<typeof planUpdateSchema> & ResolvedPlanContent,
  timestamp: bigint,
  expectedRevisionId: string
): Promise<UpdatePlanResult> {
  return prisma.$transaction(async (tx) => {
    // Lock first and compare before any write; a mismatch returns without
    // touching the page, metadata or revisions.
    const locked = await tx.$queryRaw<
      { id: string; currentRevisionId: string | null }[]
    >`
      SELECT id, current_revision_id AS "currentRevisionId"
      FROM projects_wiki_pages
      WHERE id = ${pageId} AND tenant_id = ${tenantId} AND project_id = ${projectId}
        AND deleted_at IS NULL AND kind = 'plan'
      FOR UPDATE
    `
    if (!locked[0]) return { status: 'not-found' } as const
    if (locked[0].currentRevisionId !== expectedRevisionId) {
      return {
        status: 'conflict',
        currentRevisionId: locked[0].currentRevisionId,
      } as const
    }
    // Serialize edits so metadata-only changes also get a faithful revision snapshot.
    const page = await tx.wikiPage.update({
      where: { id: pageId },
      data: { updatedAt: timestamp },
      include: { planMetadata: true },
    })
    if (!page.planMetadata)
      throw new Error('Plan page is missing its metadata.')
    const metadata = await tx.wikiPlanMetadata.update({
      where: { pageId },
      data: { kind: input.kind, status: input.status, summary: input.summary },
    })
    const title = input.title ?? page.title
    await tx.wikiPage.update({ where: { id: pageId }, data: { title } })
    const revisionId = generateId('wikiRevision')
    await tx.wikiRevision.create({
      data: {
        id: revisionId,
        tenantId,
        pageId,
        title,
        body: input.body,
        contentFormat: input.contentFormat,
        ...optionalJson(input.contentJson),
        contentSchemaVersion: input.contentSchemaVersion,
        authorUserId: input.authorUserId ?? null,
        authorExecutionId: input.authorExecutionId ?? null,
        planRevisionNumber:
          (await tx.wikiRevision.count({ where: { pageId, tenantId } })) + 1,
        planStatus: metadata.status,
        planSummary: metadata.summary,
        createdAt: timestamp,
      },
    })
    await tx.wikiPage.update({
      where: { id: pageId },
      data: { currentRevisionId: revisionId },
    })
    return { status: 'ok' } as const
  })
}
