import type { z } from 'zod'
import type { planCreateSchema } from '@876/projects/contracts'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import { recordEntityEvent } from '../projects/project-activity.js'
import {
  associationRows,
  validateAssociationTargets,
} from './plan-associations.repository.js'

/** Supersession session key in PlanAssociation metadata. */
export const SUPERSESSION_METADATA_KEY = 'supersessionId'

export function supersessionSessionId(metadata: unknown): string | null {
  if (typeof metadata !== 'object' || metadata === null) return null
  const record = metadata as Record<string, unknown>
  const current = record[SUPERSESSION_METADATA_KEY]
  return typeof current === 'string' && current.length > 0 ? current : null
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
  const [issues, goals, runs, captures, projects] = await Promise.all([
    prisma.issue.findMany({
      where: { tenantId, projectId, id: { in: ids('issue') }, deletedAt: null },
      select: { id: true, title: true },
    }),
    prisma.goal.findMany({
      where: {
        tenantId,
        projectId,
        id: { in: ids('goal') },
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
    ...goals.map((row) => [row.id, row.name] as const),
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

function planActor(
  userId?: string | null,
  executionId?: string | null
): { type: 'user' | 'agent' | 'system'; id: string | null } {
  if (executionId) return { type: 'agent', id: executionId }
  if (userId) return { type: 'user', id: userId }
  return { type: 'system', id: null }
}

export async function createPlan(
  tenantId: string,
  projectId: string,
  input: z.output<typeof planCreateSchema> & ResolvedPlanContent,
  timestamp: bigint,
  captureId?: string,
  sourceRef: string | null = null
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
          planId: null,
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
    if (invalid) return { error: invalid, planId: null }
    if (input.dryRun) return { error: null, planId: null }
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
          planId: null,
        }
    }
    const id = generateId('plan')
    const revisionId = generateId('planRevision')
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
    await tx.plan.create({
      data: {
        id,
        tenantId,
        projectId,
        title: input.title,
        key: `plan-${id}`,
        summary: input.summary ?? null,
        kind: input.kind,
        status: input.status,
        sourceRef,
        currentRevisionId: revisionId,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    })
    await tx.planRevision.create({
      data: {
        id: revisionId,
        tenantId,
        projectId,
        planId: id,
        number: 1,
        title: input.title,
        bodyMarkdown: content.body,
        contentFormat: content.contentFormat,
        ...optionalJson(content.contentJson),
        contentSchemaVersion: content.contentSchemaVersion,
        status: input.status,
        summary: input.summary ?? null,
        sourceRef: null,
        draftedByKind: input.authorExecutionId ? 'execution' : 'user',
        draftedById: input.authorExecutionId ?? input.authorUserId ?? null,
        createdAt: timestamp,
      },
    })
    await tx.planAssociation.createMany({
      data: associationRows(
        { id, tenantId, projectId },
        input.associations,
        timestamp,
        input.authorUserId,
        input.authorExecutionId
      ),
    })
    await recordEntityEvent(tx, {
      tenantId,
      entityType: 'plan',
      entityId: id,
      actor: planActor(input.authorUserId, input.authorExecutionId),
      createdAt: timestamp,
      type: 'created',
      to: input.status,
      metadata: { kind: input.kind },
    })
    return { error: null, planId: id }
  })
}

export type UpdatePlanResult =
  | { status: 'ok' }
  | { status: 'conflict'; currentRevisionId: string | null }
  | { status: 'invalid-status'; error: string }
  | { status: 'completed-run' }
  | { status: 'dry-run' }
  | { status: 'not-found' }

export async function updatePlan(
  tenantId: string,
  projectId: string,
  planId: string,
  input: {
    title?: string
    summary?: string | null
    kind?: 'exploration' | 'project' | 'goal-plan'
    status?: 'draft' | 'active' | 'superseded' | 'completed'
    authorUserId?: string | null
    authorExecutionId?: string | null
    contentSchemaVersion?: number | null
    dryRun?: boolean
  } & ResolvedPlanContent,
  timestamp: bigint,
  expectedRevisionId: string
): Promise<UpdatePlanResult> {
  return prisma.$transaction(async (tx) => {
    // Lock first and compare before any write; a mismatch returns without
    // touching the plan or revisions.
    const locked = await tx.$queryRaw<
      {
        id: string
        currentRevisionId: string | null
        status: string | null
      }[]
    >`
      SELECT id, current_revision_id AS "currentRevisionId", status
      FROM projects_plans
      WHERE id = ${planId} AND tenant_id = ${tenantId} AND project_id = ${projectId}
        AND kind IS NOT NULL AND kind <> 'issue-plan'
      FOR UPDATE
    `
    if (!locked[0]) return { status: 'not-found' } as const
    if (locked[0].status === 'completed')
      return { status: 'completed-run' } as const
    const completedRun = await tx.run.findFirst({
      where: {
        tenantId,
        planId,
        status: 'completed',
      },
      select: { id: true },
    })
    if (completedRun) return { status: 'completed-run' } as const
    if (locked[0].currentRevisionId !== expectedRevisionId) {
      return {
        status: 'conflict',
        currentRevisionId: locked[0].currentRevisionId,
      } as const
    }
    const planStatus = locked[0].status
    if (
      planStatus === null ||
      !Object.hasOwn(PLAN_STATUS_TRANSITIONS, planStatus)
    )
      throw new Error(`Invalid canonical Plan status: ${planStatus}`)
    if (input.status !== undefined) {
      const checked = transitionPlanStatus(
        planStatus as PlanStatus,
        input.status
      )
      if (!checked.ok)
        return { status: 'invalid-status', error: checked.error } as const
    }
    if (input.dryRun) return { status: 'dry-run' } as const
    // Serialize edits so metadata-only changes also get a faithful revision.
    const plan = await tx.plan.update({
      where: { id: planId },
      data: {
        title: input.title ?? undefined,
        summary: input.summary !== undefined ? input.summary : undefined,
        kind: input.kind ?? undefined,
        status: input.status ?? undefined,
        updatedAt: timestamp,
      },
    })
    const title = input.title ?? plan.title
    const revisionId = generateId('planRevision')
    const number =
      (await tx.planRevision.count({ where: { planId, tenantId } })) + 1
    await tx.planRevision.create({
      data: {
        id: revisionId,
        tenantId,
        projectId,
        planId,
        number,
        title,
        bodyMarkdown: input.body,
        contentFormat: input.contentFormat,
        ...optionalJson(input.contentJson),
        contentSchemaVersion:
          input.contentSchemaVersion !== undefined
            ? input.contentSchemaVersion
            : undefined,
        status: plan.status,
        summary: plan.summary,
        sourceRef: plan.sourceRef,
        draftedByKind: input.authorExecutionId ? 'execution' : 'user',
        draftedById: input.authorExecutionId ?? input.authorUserId ?? null,
        createdAt: timestamp,
      },
    })
    await tx.plan.update({
      where: { id: planId },
      data: { currentRevisionId: revisionId },
    })
    await recordEntityEvent(tx, {
      tenantId,
      entityType: 'plan',
      entityId: planId,
      actor: planActor(input.authorUserId, input.authorExecutionId),
      createdAt: timestamp,
      type: planStatus !== plan.status ? 'status_changed' : 'revised',
      from: planStatus,
      to: plan.status,
      metadata: { revision: number },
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

export type PlanFeedbackRow = {
  id: string
  tenantId: string
  planId: string
  revisionId: string
  blockId: string
  kind: string
  payload: Prisma.JsonValue
  authorUserId: string
  resolvedByRevisionId: string | null
  createdAt: bigint
}

export async function findPlanRevision(
  tenantId: string,
  projectId: string,
  planId: string,
  revisionId: string
) {
  return prisma.planRevision.findFirst({
    where: {
      id: revisionId,
      planId,
      tenantId,
      projectId,
    },
  })
}

export async function saveFeedback(
  tenantId: string,
  planId: string,
  data: {
    revisionId: string
    blockId: string
    kind: 'decision' | 'comment'
    payload: Prisma.InputJsonValue
    authorUserId: string
    timestamp: bigint
  }
): Promise<PlanFeedbackRow> {
  return prisma.$transaction(async (tx) => {
    if (data.kind === 'decision') {
      const existing = await tx.planFeedback.findFirst({
        where: {
          tenantId,
          planId,
          revisionId: data.revisionId,
          blockId: data.blockId,
          authorUserId: data.authorUserId,
          kind: 'decision',
        },
      })
      if (existing) {
        return tx.planFeedback.update({
          where: { id: existing.id },
          data: {
            payload: data.payload,
            createdAt: data.timestamp,
          },
        })
      }
    }
    const id = generateId('planFeedback')
    return tx.planFeedback.create({
      data: {
        id,
        tenantId,
        planId,
        revisionId: data.revisionId,
        blockId: data.blockId,
        kind: data.kind,
        payload: data.payload,
        authorUserId: data.authorUserId,
        resolvedByRevisionId: null,
        createdAt: data.timestamp,
      },
    })
  })
}

export async function listFeedback(
  tenantId: string,
  planId: string,
  query?: { revisionId?: string }
): Promise<PlanFeedbackRow[]> {
  const where: Prisma.PlanFeedbackWhereInput = {
    tenantId,
    planId,
  }
  if (query?.revisionId) {
    where.revisionId = query.revisionId
  }
  return prisma.planFeedback.findMany({
    where,
    orderBy: { createdAt: 'asc' },
  })
}

export async function findFeedbackById(
  tenantId: string,
  id: string
): Promise<PlanFeedbackRow | null> {
  return prisma.planFeedback.findFirst({
    where: {
      id,
      tenantId,
    },
  })
}

export async function resolveFeedback(
  tenantId: string,
  id: string,
  resolvedByRevisionId: string
): Promise<PlanFeedbackRow> {
  return prisma.planFeedback.update({
    where: { id },
    data: {
      resolvedByRevisionId,
    },
  })
}
