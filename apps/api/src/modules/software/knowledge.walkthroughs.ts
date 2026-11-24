import type {
  Walkthrough,
  WalkthroughDeleted,
  WalkthroughInput,
  WalkthroughPatch,
} from '@876/projects/contracts'

import { prisma } from '../../db/index.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import {
  DEFAULT_PAGE,
  MAX_PAGE,
  pageOf,
  recordKnowledgeEvent,
  resolveEntity,
  resolveProjectScope,
  type KnowledgeActor,
  type ProjectScope,
} from './knowledge.actor.js'

type WalkthroughRow = Prisma.WalkthroughGetPayload<{
  include: { steps: true }
}>

export function serializeWalkthrough(row: WalkthroughRow): Walkthrough {
  return {
    object: 'projects.walkthrough',
    id: row.id,
    projectId: row.projectId,
    entityId: row.entityId,
    title: row.title,
    demoOrganizationNote: row.demoOrganizationNote,
    steps: [...row.steps]
      .sort((a, b) => a.position - b.position)
      .map((step) => ({
        id: step.id,
        position: step.position,
        instruction: step.instruction,
        expected: step.expected,
        attachmentId: step.attachmentId,
      })),
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
  }
}

async function checkStepAttachments(
  scope: ProjectScope,
  steps: ReadonlyArray<{ attachmentId?: string | null }>
): Promise<ProjectsError | null> {
  const ids = [
    ...new Set(
      steps
        .map((step) => step.attachmentId)
        .filter((id): id is string => typeof id === 'string' && id.length > 0)
    ),
  ]
  if (ids.length === 0) return null
  const found = await prisma.attachmentLink.findMany({
    where: {
      tenantId: scope.tenantId,
      projectId: scope.projectId,
      id: { in: ids },
    },
    select: { id: true },
  })
  return found.length === ids.length
    ? null
    : getError('projects/attachment-link-not-found')
}

export async function listWalkthroughs(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef: string,
  filters: { entity?: string; limit?: number; after?: string }
) {
  const resolved = await resolveProjectScope(organizationId, projectRef, actor)
  if (resolved.error) return { data: null, error: resolved.error }
  const scope = resolved.scope
  const entity = filters.entity
    ? await resolveEntity(prisma, scope, filters.entity)
    : null
  if (filters.entity && !entity)
    return {
      data: pageOf([], DEFAULT_PAGE, `/projects/${scope.projectId}/walkthroughs`),
      error: null,
    }
  const limit = Math.min(Math.max(filters.limit ?? DEFAULT_PAGE, 1), MAX_PAGE)
  const where = {
    tenantId: scope.tenantId,
    projectId: scope.projectId,
    ...(entity ? { entityId: entity.id } : {}),
  }
  if (filters.after) {
    const cursorRow = await prisma.walkthrough.findFirst({
      where: { id: filters.after, ...where },
      select: { id: true },
    })
    if (!cursorRow)
      return {
        data: pageOf([], limit, `/projects/${scope.projectId}/walkthroughs`),
        error: null,
      }
  }
  const rows = await prisma.walkthrough.findMany({
    where,
    include: { steps: { orderBy: { position: 'asc' } } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: limit + 1,
    ...(filters.after ? { cursor: { id: filters.after }, skip: 1 } : {}),
  })
  const page = pageOf(rows, limit, `/projects/${scope.projectId}/walkthroughs`)
  return {
    data: { ...page, data: page.data.map(serializeWalkthrough) },
    error: null,
  }
}

export async function getWalkthrough(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef: string,
  walkthroughId: string
): Promise<ServiceResult<Walkthrough>> {
  const resolved = await resolveProjectScope(organizationId, projectRef, actor)
  if (resolved.error) return { data: null, error: resolved.error }
  const row = await prisma.walkthrough.findFirst({
    where: {
      id: walkthroughId,
      tenantId: resolved.scope.tenantId,
      projectId: resolved.scope.projectId,
    },
    include: { steps: { orderBy: { position: 'asc' } } },
  })
  return row
    ? { data: serializeWalkthrough(row), error: null }
    : { data: null, error: getError('projects/walkthrough-not-found') }
}

export async function createWalkthrough(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef: string,
  input: WalkthroughInput
): Promise<ServiceResult<Walkthrough>> {
  const resolved = await resolveProjectScope(
    organizationId,
    projectRef,
    actor,
    'write'
  )
  if (resolved.error) return { data: null, error: resolved.error }
  const scope = resolved.scope
  const entity = await resolveEntity(prisma, scope, input.entity)
  if (!entity)
    return { data: null, error: getError('projects/software-entity-not-found') }
  const attachmentError = await checkStepAttachments(scope, input.steps)
  if (attachmentError) return { data: null, error: attachmentError }
  const at = toDbUnixSeconds(nowUnixSeconds())
  const row = await prisma.$transaction(async (tx) => {
    const id = generateId('walkthrough')
    const created = await tx.walkthrough.create({
      data: {
        id,
        tenantId: scope.tenantId,
        projectId: scope.projectId,
        entityId: entity.id,
        title: input.title,
        demoOrganizationNote: input.demoOrganizationNote ?? null,
        createdByUserId: actor.userId,
        createdByExecutionId: actor.executionId,
        createdAt: at,
        updatedAt: at,
        steps: {
          create: input.steps.map((step, position) => ({
            id: generateId('walkthroughStep'),
            tenantId: scope.tenantId,
            position,
            instruction: step.instruction,
            expected: step.expected,
            attachmentId: step.attachmentId ?? null,
            createdAt: at,
            updatedAt: at,
          })),
        },
      },
      include: { steps: { orderBy: { position: 'asc' } } },
    })
    await recordKnowledgeEvent(tx, {
      tenantId: scope.tenantId,
      projectId: scope.projectId,
      actor,
      entityType: 'walkthrough',
      entityId: created.id,
      eventType: 'walkthrough.created',
      at,
      metadata: { entityId: entity.id, steps: created.steps.length },
    })
    return created
  })
  return { data: serializeWalkthrough(row), error: null }
}

export async function updateWalkthrough(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef: string,
  walkthroughId: string,
  patch: WalkthroughPatch
): Promise<ServiceResult<Walkthrough>> {
  const resolved = await resolveProjectScope(
    organizationId,
    projectRef,
    actor,
    'write'
  )
  if (resolved.error) return { data: null, error: resolved.error }
  const scope = resolved.scope
  if (patch.steps) {
    const attachmentError = await checkStepAttachments(scope, patch.steps)
    if (attachmentError) return { data: null, error: attachmentError }
  }
  const at = toDbUnixSeconds(nowUnixSeconds())
  const outcome = await prisma.$transaction(async (tx) => {
    const current = await tx.walkthrough.findFirst({
      where: {
        id: walkthroughId,
        tenantId: scope.tenantId,
        projectId: scope.projectId,
      },
      select: { id: true, entityId: true },
    })
    if (!current) return { error: getError('projects/walkthrough-not-found') }
    if (patch.steps) {
      await tx.walkthroughStep.deleteMany({
        where: { tenantId: scope.tenantId, walkthroughId: current.id },
      })
    }
    const updated = await tx.walkthrough.update({
      where: { id: current.id },
      data: {
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.demoOrganizationNote !== undefined
          ? { demoOrganizationNote: patch.demoOrganizationNote }
          : {}),
        updatedAt: at,
        ...(patch.steps
          ? {
              steps: {
                create: patch.steps.map((step, position) => ({
                  id: generateId('walkthroughStep'),
                  tenantId: scope.tenantId,
                  position,
                  instruction: step.instruction,
                  expected: step.expected,
                  attachmentId: step.attachmentId ?? null,
                  createdAt: at,
                  updatedAt: at,
                })),
              },
            }
          : {}),
      },
      include: { steps: { orderBy: { position: 'asc' } } },
    })
    await recordKnowledgeEvent(tx, {
      tenantId: scope.tenantId,
      projectId: scope.projectId,
      actor,
      entityType: 'walkthrough',
      entityId: updated.id,
      eventType: 'walkthrough.updated',
      at,
      metadata: { entityId: current.entityId, steps: updated.steps.length },
    })
    return { row: updated }
  })
  if ('error' in outcome && outcome.error)
    return { data: null, error: outcome.error }
  return {
    data: serializeWalkthrough((outcome as { row: WalkthroughRow }).row),
    error: null,
  }
}

export async function deleteWalkthrough(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef: string,
  walkthroughId: string
): Promise<ServiceResult<WalkthroughDeleted>> {
  const resolved = await resolveProjectScope(
    organizationId,
    projectRef,
    actor,
    'write'
  )
  if (resolved.error) return { data: null, error: resolved.error }
  const scope = resolved.scope
  const at = toDbUnixSeconds(nowUnixSeconds())
  const outcome = await prisma.$transaction(async (tx) => {
    const current = await tx.walkthrough.findFirst({
      where: {
        id: walkthroughId,
        tenantId: scope.tenantId,
        projectId: scope.projectId,
      },
      select: { id: true, entityId: true },
    })
    if (!current) return { error: getError('projects/walkthrough-not-found') }
    await tx.walkthrough.delete({ where: { id: current.id } })
    await recordKnowledgeEvent(tx, {
      tenantId: scope.tenantId,
      projectId: scope.projectId,
      actor,
      entityType: 'walkthrough',
      entityId: current.id,
      eventType: 'walkthrough.deleted',
      at,
      metadata: { entityId: current.entityId },
    })
    return { id: current.id }
  })
  if ('error' in outcome && outcome.error)
    return { data: null, error: outcome.error }
  return {
    data: {
      object: 'projects.walkthrough',
      id: (outcome as { id: string }).id,
      deleted: true,
    },
    error: null,
  }
}
