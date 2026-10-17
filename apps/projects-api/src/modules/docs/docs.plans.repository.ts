import type { z } from 'zod'
import type { planCreateSchema } from '@876/projects/contracts'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import {
  associationRows,
  validateAssociationTargets,
} from './docs.plan-associations.repository.js'

/** Section key for the plan body. Every plan page carries exactly one. */
export const PLAN_BODY_SECTION_KEY = 'body'

/**
 * Supersession session key in DocsPageLink metadata for links written
 * after the M6 cutover. Migrated rows use `wikiSupersessionId`; readers
 * accept both.
 */
export const SUPERSESSION_METADATA_KEY = 'supersessionId'
export const LEGACY_SUPERSESSION_METADATA_KEY = 'wikiSupersessionId'

export function supersessionSessionId(metadata: unknown): string | null {
  if (typeof metadata !== 'object' || metadata === null) return null
  const record = metadata as Record<string, unknown>
  const current = record[SUPERSESSION_METADATA_KEY]
  if (typeof current === 'string' && current.length > 0) return current
  const legacy = record[LEGACY_SUPERSESSION_METADATA_KEY]
  return typeof legacy === 'string' && legacy.length > 0 ? legacy : null
}

/**
 * Prisma nullable-JSON write shape: absent content omits the column (SQL
 * NULL), present content writes the JSON document.
 */
export function optionalJson(
  value: unknown
): { contentJson: Prisma.InputJsonValue } | Record<string, never> {
  if (value === undefined || value === null) return {}
  return { contentJson: value as Prisma.InputJsonValue }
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

export type ResolvedPlanContent = {
  body: string
  contentFormat: string
  contentJson: unknown
  contentSchemaVersion: number | null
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
    const id = generateId('docsPage')
    const sectionId = generateId('docsSection')
    const revisionId = generateId('docsRevision')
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
    const entityLink = input.associations.find(
      (link) =>
        link.targetType === 'software-entity' &&
        ['documents', 'primary', 'implements'].includes(link.relation)
    )
    await tx.docsPage.create({
      data: {
        id,
        tenantId,
        projectId,
        title: input.title,
        key: `plan-${id}`,
        summary: input.summary ?? null,
        mode: 'overview',
        audience: 'internal',
        visibility: 'internal',
        lifecycle: 'active',
        entityId: entityLink?.targetId ?? null,
        parentPageId: null,
        navigationOrder: null,
        planKind: input.kind,
        planStatus: input.status,
        planSummary: input.summary ?? null,
        publishedRevisionId: revisionId,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    })
    await tx.docsSection.create({
      data: {
        id: sectionId,
        tenantId,
        projectId,
        pageId: id,
        key: PLAN_BODY_SECTION_KEY,
        title: input.title,
        order: 0,
        owner: 'authored',
        bodyMarkdown: content.body,
        contentFormat: content.contentFormat,
        ...optionalJson(content.contentJson),
        visibility: 'internal',
        version: 1,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    })
    await tx.docsRevision.create({
      data: {
        id: revisionId,
        tenantId,
        projectId,
        pageId: id,
        state: 'published',
        runId: null,
        executionId: null,
        draftedByKind: input.authorExecutionId ? 'execution' : 'user',
        draftedById: input.authorExecutionId ?? input.authorUserId ?? null,
        planRevisionNumber: 1,
        planStatus: input.status,
        planSummary: input.summary ?? null,
        createdAt: timestamp,
        publishedAt: timestamp,
      },
    })
    await tx.docsRevisionSection.create({
      data: {
        id: generateId('docsRevisionSection'),
        revisionId,
        sectionId,
        key: PLAN_BODY_SECTION_KEY,
        title: input.title,
        order: 0,
        owner: 'authored',
        bodyMarkdown: content.body,
        contentFormat: content.contentFormat,
        ...optionalJson(content.contentJson),
        version: 1,
      },
    })
    await tx.docsPublication.create({
      data: {
        id: generateId('docsPublication'),
        tenantId,
        projectId,
        pageId: id,
        revisionId,
        visibility: 'internal',
        publishedAt: timestamp,
        publishedByKind: input.authorExecutionId ? 'execution' : 'user',
        publishedById: input.authorExecutionId ?? input.authorUserId ?? null,
        createdAt: timestamp,
      },
    })
    await tx.docsPageLink.createMany({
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

export async function updatePlan(
  tenantId: string,
  projectId: string,
  pageId: string,
  input: {
    title?: string
    summary?: string | null
    kind?: 'exploration' | 'project' | 'milestone-plan'
    status?: 'draft' | 'active' | 'superseded' | 'completed'
    authorUserId?: string | null
    authorExecutionId?: string | null
    contentSchemaVersion?: number | null
  } & ResolvedPlanContent,
  timestamp: bigint,
  expectedRevisionId: string
): Promise<UpdatePlanResult> {
  return prisma.$transaction(async (tx) => {
    // Lock first and compare before any write; a mismatch returns without
    // touching the page or revisions.
    const locked = await tx.$queryRaw<
      { id: string; publishedRevisionId: string | null }[]
    >`
      SELECT id, published_revision_id AS "publishedRevisionId"
      FROM projects_docs_pages
      WHERE id = ${pageId} AND tenant_id = ${tenantId} AND project_id = ${projectId}
        AND lifecycle <> 'archived' AND plan_kind IS NOT NULL AND plan_kind <> 'issue-plan'
      FOR UPDATE
    `
    if (!locked[0]) return { status: 'not-found' } as const
    if (locked[0].publishedRevisionId !== expectedRevisionId) {
      return {
        status: 'conflict',
        currentRevisionId: locked[0].publishedRevisionId,
      } as const
    }
    // Serialize edits so metadata-only changes also get a faithful revision snapshot.
    const page = await tx.docsPage.update({
      where: { id: pageId },
      data: {
        title: input.title ?? undefined,
        summary: input.summary !== undefined ? input.summary : undefined,
        planKind: input.kind ?? undefined,
        planStatus: input.status ?? undefined,
        planSummary: input.summary !== undefined ? input.summary : undefined,
        updatedAt: timestamp,
      },
      include: { sections: { where: { key: PLAN_BODY_SECTION_KEY } } },
    })
    const section = page.sections[0]
    if (!section) throw new Error('Plan page is missing its body section.')
    const title = input.title ?? page.title
    const nextVersion = section.version + 1
    await tx.docsSection.update({
      where: { id: section.id },
      data: {
        title,
        bodyMarkdown: input.body,
        contentFormat: input.contentFormat,
        ...(input.contentJson === undefined || input.contentJson === null
          ? { contentJson: Prisma.JsonNull }
          : {
              contentJson: input.contentJson as Prisma.InputJsonValue,
            }),
        version: nextVersion,
        updatedAt: timestamp,
      },
    })
    const revisionId = generateId('docsRevision')
    await tx.docsRevision.create({
      data: {
        id: revisionId,
        tenantId,
        projectId,
        pageId,
        state: 'published',
        runId: null,
        executionId: null,
        draftedByKind: input.authorExecutionId ? 'execution' : 'user',
        draftedById: input.authorExecutionId ?? input.authorUserId ?? null,
        planRevisionNumber:
          (await tx.docsRevision.count({ where: { pageId, tenantId } })) + 1,
        planStatus: page.planStatus,
        planSummary: page.planSummary,
        createdAt: timestamp,
        publishedAt: timestamp,
      },
    })
    await tx.docsRevisionSection.create({
      data: {
        id: generateId('docsRevisionSection'),
        revisionId,
        sectionId: section.id,
        key: PLAN_BODY_SECTION_KEY,
        title,
        order: 0,
        owner: 'authored',
        bodyMarkdown: input.body,
        contentFormat: input.contentFormat,
        ...optionalJson(input.contentJson),
        version: nextVersion,
      },
    })
    if (locked[0].publishedRevisionId)
      await tx.docsRevision.updateMany({
        where: {
          id: locked[0].publishedRevisionId,
          tenantId,
          state: 'published',
        },
        data: { state: 'superseded' },
      })
    await tx.docsPage.update({
      where: { id: pageId },
      data: { publishedRevisionId: revisionId },
    })
    await tx.docsPublication.create({
      data: {
        id: generateId('docsPublication'),
        tenantId,
        projectId,
        pageId,
        revisionId,
        visibility: 'internal',
        publishedAt: timestamp,
        publishedByKind: input.authorExecutionId ? 'execution' : 'user',
        publishedById: input.authorExecutionId ?? input.authorUserId ?? null,
        createdAt: timestamp,
      },
    })
    return { status: 'ok' } as const
  })
}

type PlanStatus = 'draft' | 'active' | 'superseded' | 'completed'

const PLAN_STATUS_TRANSITIONS: Record<PlanStatus, PlanStatus[]> = {
  draft: ['active', 'superseded'],
  active: ['superseded', 'completed'],
  superseded: ['active'],
  completed: [],
}

export function transitionPlanStatus(from: PlanStatus, to: PlanStatus) {
  if (from === to) return { ok: true as const }
  if (!PLAN_STATUS_TRANSITIONS[from].includes(to))
    return {
      ok: false as const,
      error: `Cannot move plan status from ${from} to ${to}.`,
    }
  return { ok: true as const }
}
