import { plansQuerySchema, type PlansQuery } from '@876/projects/contracts'
import type { z } from 'zod'
import type {
  planCreateSchema,
  planUpdateSchema,
} from '@876/projects/contracts'
import { prisma } from '../../db/index.js'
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
  const { status, kind, phaseId, limit, starting_after } = plansQuerySchema.parse(query)
  return prisma.wikiPage.findMany({
    where: {
      tenantId,
      projectId,
      deletedAt: null,
      ...(phaseId ? { associations: { some: { tenantId, projectId, targetType: 'phase', targetId: phaseId } } } : {}),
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
                kind: 'implementation-plan',
                ...(status === 'active'
                  ? {
                      OR: [
                        { implementationPlanStatus: 'active' },
                        { implementationPlanStatus: null },
                      ],
                    }
                  : status
                    ? { implementationPlanStatus: status }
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

export async function planContext(
  tenantId: string,
  projectId: string,
  pageId: string
) {
  const [metadata, pinnedRuns] = await Promise.all([
    prisma.wikiPlanMetadata.findUnique({ where: { pageId } }),
    prisma.implementationRun.findMany({
      where: { tenantId, projectId, planPageId: pageId },
      select: { id: true, planRevisionId: true },
      take: 100,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    }),
  ])
  return { metadata, pinnedRuns }
}

export async function planHistory(tenantId: string, pageId: string, query: { limit: number; starting_after?: string }) {
  return prisma.wikiRevision.findMany({
    where: { tenantId, pageId },
    select: { id: true, pageId: true, title: true, authorUserId: true, authorExecutionId: true, createdAt: true },
    orderBy: [{ planRevisionNumber: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }, { id: 'desc' }],
    take: query.limit + 1,
    ...(query.starting_after ? { cursor: { id: query.starting_after }, skip: 1 } : {}),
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
  const [issues, phases, runs, captures, projects] = await Promise.all([
    prisma.issue.findMany({
      where: { tenantId, projectId, id: { in: ids('issue') }, deletedAt: null },
      select: { id: true, title: true },
    }),
    prisma.milestone.findMany({
      where: { tenantId, projectId, id: { in: ids('phase') }, deletedAt: null },
      select: { id: true, name: true },
    }),
    prisma.implementationRun.findMany({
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
    ...phases.map((row) => [row.id, row.name] as const),
    ...runs.map((row) => [row.id, row.title] as const),
    ...captures.map((row) => [row.id, row.title] as const),
    ...projects.map((row) => [row.id, row.name] as const),
  ])
}

export async function createPlan(
  tenantId: string,
  projectId: string,
  input: z.output<typeof planCreateSchema>,
  timestamp: bigint,
  captureId?: string
) {
  return prisma.$transaction(async (tx) => {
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
        where: { id: captureId, tenantId, status: 'inbox', OR: [{ projectId }, { projectId: null }] },
        data: { status: 'promoted', projectId, updatedAt: timestamp },
      })
      if (claim.count !== 1) return { error: 'This Capture has already been promoted.', pageId: null }
    }
    const id = generateId('wikiPage')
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
        createdAt: timestamp,
        updatedAt: timestamp,
        issueId: issueLinks.length === 1 ? issueLinks[0]!.targetId : null,
        implementationRunId:
          runLinks.length === 1 ? runLinks[0]!.targetId : null,
        planMetadata: {
          create: {
            kind: input.kind,
            status: input.status,
            summary: input.summary ?? null,
          },
        },
        revisions: {
          create: {
            id: generateId('wikiRevision'),
            tenantId,
            title: input.title,
            body: input.body,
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

export async function updatePlan(
  tenantId: string,
  projectId: string,
  pageId: string,
  input: z.output<typeof planUpdateSchema>,
  timestamp: bigint
) {
  return prisma.$transaction(async (tx) => {
    // Serialize edits so metadata-only changes also get a faithful revision snapshot.
    const page = await tx.wikiPage.update({
      where: { id: pageId, tenantId, projectId, deletedAt: null, kind: 'plan' },
      data: { updatedAt: timestamp },
      include: { planMetadata: true },
    })
    if (!page.planMetadata)
      throw new Error('Plan page is missing its metadata.')
    const latest = await tx.wikiRevision.findFirstOrThrow({
      where: { pageId, tenantId },
      orderBy: [
        { planRevisionNumber: { sort: 'desc', nulls: 'last' } },
        { createdAt: 'desc' },
        { id: 'desc' },
      ],
    })
    const metadata = await tx.wikiPlanMetadata.update({
      where: { pageId },
      data: { kind: input.kind, status: input.status, summary: input.summary },
    })
    const title = input.title ?? page.title
    await tx.wikiPage.update({ where: { id: pageId }, data: { title } })
    await tx.wikiRevision.create({
      data: {
        id: generateId('wikiRevision'),
        tenantId,
        pageId,
        title,
        body: input.body ?? latest.body,
        authorUserId: input.authorUserId ?? null,
        authorExecutionId: input.authorExecutionId ?? null,
        planRevisionNumber:
          (await tx.wikiRevision.count({ where: { pageId, tenantId } })) + 1,
        planStatus: metadata.status,
        planSummary: metadata.summary,
        createdAt: timestamp,
      },
    })
  })
}
