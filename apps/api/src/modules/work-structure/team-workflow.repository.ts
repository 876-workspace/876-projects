import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import {
  applyWorkflowStateMove,
  issueLifecycle,
  reassignWorkflowState,
  recordIssueActivity,
} from '../issues/index.js'

export type WorkflowActor = {
  type: 'user' | 'agent' | 'system'
  id: string | null
}

export type TeamWorkflowFailure =
  | 'team-not-customized'
  | 'key-taken'
  | 'state-not-found'
  | 'default-required'
  | 'last-state'
  | 'replacement-required'
  | 'replacement-invalid'
  | 'invalid-order'

export class TeamWorkflowError extends Error {
  constructor(public failure: TeamWorkflowFailure) {
    super(failure)
  }
}

type Tx = Prisma.TransactionClient

export function listTeamStates(tenantId: string, teamId: string) {
  return prisma.workflowState.findMany({
    where: { tenantId, teamId, archivedAt: null },
    orderBy: [{ position: 'asc' }, { key: 'asc' }],
  })
}

async function activeStates(tx: Tx, tenantId: string, teamId: string) {
  return tx.workflowState.findMany({
    where: { tenantId, teamId, archivedAt: null },
    orderBy: [{ position: 'asc' }, { key: 'asc' }],
  })
}

/** Copies tenant defaults into Team-owned states once; later calls change nothing. */
export async function customizeTeamStates(
  tenantId: string,
  teamId: string,
  timestamp: bigint
) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT 1 FROM projects_teams WHERE tenant_id = ${tenantId} AND id = ${teamId} FOR UPDATE`
    return customizeTeamStatesInTransaction(tx, tenantId, teamId, timestamp)
  })
}

async function customizeTeamStatesInTransaction(
  tx: Tx,
  tenantId: string,
  teamId: string,
  timestamp: bigint
) {
  if ((await activeStates(tx, tenantId, teamId)).length === 0) {
    const defaults = await tx.workflowState.findMany({
      where: { tenantId, teamId: null, archivedAt: null },
      orderBy: [{ position: 'asc' }, { key: 'asc' }],
    })
    const copies = defaults.map((state) => ({
      id: generateId('workflowState'),
      tenantId,
      teamId,
      key: state.key,
      name: state.name,
      category: state.category,
      color: state.color,
      description: state.description,
      isDefault: state.isDefault,
      position: state.position,
      createdAt: timestamp,
      updatedAt: timestamp,
    }))
    await tx.workflowState.createMany({ data: copies, skipDuplicates: true })
    for (const [index, copy] of copies.entries()) {
      await reassignWorkflowState(tx, {
        tenantId,
        teamId,
        fromStateId: defaults[index].id,
        toStateId: copy.id,
      })
    }
  }
  return activeStates(tx, tenantId, teamId)
}

/** Called while the Team row is locked, in the same transaction as enabling triage. */
export async function ensureTeamTriageState(
  tx: Tx,
  tenantId: string,
  teamId: string,
  timestamp: bigint
) {
  const states = await customizeTeamStatesInTransaction(
    tx,
    tenantId,
    teamId,
    timestamp
  )
  if (states.some((state) => state.category === 'triage')) return
  const existing = await tx.workflowState.findMany({
    where: { tenantId, teamId },
    select: { key: true },
  })
  const keys = new Set(existing.map((state) => state.key))
  let key = 'triage'
  for (let suffix = 2; keys.has(key); suffix++) key = `triage-${suffix}`
  await tx.workflowState.create({
    data: {
      id: generateId('workflowState'),
      tenantId,
      teamId,
      key,
      name: 'Triage',
      category: 'triage',
      color: '#bec2c8',
      isDefault: false,
      position: 0,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  })
}

async function requireCustomized(tx: Tx, tenantId: string, teamId: string) {
  await tx.$executeRaw`SELECT 1 FROM projects_teams WHERE tenant_id = ${tenantId} AND id = ${teamId} FOR UPDATE`
  const states = await activeStates(tx, tenantId, teamId)
  if (states.length === 0) throw new TeamWorkflowError('team-not-customized')
  return states
}

export async function createTeamState(
  tenantId: string,
  teamId: string,
  data: {
    key: string
    name: string
    category: string
    color: string
    description?: string | null
    isDefault?: boolean
    position?: number
  },
  timestamp: bigint
) {
  return prisma.$transaction(async (tx) => {
    const states = await requireCustomized(tx, tenantId, teamId)
    if (states.some((state) => state.key === data.key))
      throw new TeamWorkflowError('key-taken')
    const archivedSameKey = await tx.workflowState.findFirst({
      where: { tenantId, teamId, key: data.key },
    })
    if (archivedSameKey) throw new TeamWorkflowError('key-taken')
    if (data.isDefault)
      await tx.workflowState.updateMany({
        where: { tenantId, teamId, archivedAt: null },
        data: { isDefault: false, updatedAt: timestamp },
      })
    return tx.workflowState.create({
      data: {
        id: generateId('workflowState'),
        tenantId,
        teamId,
        key: data.key,
        name: data.name,
        category: data.category,
        color: data.color,
        description: data.description ?? null,
        isDefault: data.isDefault === true,
        position:
          data.position ?? Math.max(-1, ...states.map((s) => s.position)) + 1,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    })
  })
}

export async function updateTeamState(
  tenantId: string,
  teamId: string,
  id: string,
  patch: {
    name?: string
    color?: string
    description?: string | null
    isDefault?: boolean
    position?: number
  },
  timestamp: bigint
) {
  return prisma.$transaction(async (tx) => {
    const states = await requireCustomized(tx, tenantId, teamId)
    const existing = states.find((state) => state.id === id)
    if (!existing) throw new TeamWorkflowError('state-not-found')
    if (existing.isDefault && patch.isDefault === false)
      throw new TeamWorkflowError('default-required')
    if (patch.isDefault === true && !existing.isDefault)
      await tx.workflowState.updateMany({
        where: { tenantId, teamId, archivedAt: null },
        data: { isDefault: false, updatedAt: timestamp },
      })
    return tx.workflowState.update({
      where: { id },
      data: { ...patch, updatedAt: timestamp },
    })
  })
}

/** Sets position to the index of each ID; the list must be exactly the active set. */
export async function reorderTeamStates(
  tenantId: string,
  teamId: string,
  orderedIds: string[],
  timestamp: bigint
) {
  return prisma.$transaction(async (tx) => {
    const states = await requireCustomized(tx, tenantId, teamId)
    const ids = new Set(orderedIds)
    if (
      ids.size !== orderedIds.length ||
      ids.size !== states.length ||
      !states.every((state) => ids.has(state.id))
    )
      throw new TeamWorkflowError('invalid-order')
    for (const [index, id] of orderedIds.entries())
      await tx.workflowState.update({
        where: { id },
        data: { position: index, updatedAt: timestamp },
      })
    return activeStates(tx, tenantId, teamId)
  })
}

export async function archiveTeamState(
  tenantId: string,
  teamId: string,
  id: string,
  replacementStateId: string | null,
  actor: WorkflowActor,
  timestamp: bigint
) {
  return prisma.$transaction(async (tx) => {
    const states = await requireCustomized(tx, tenantId, teamId)
    const state = states.find((candidate) => candidate.id === id)
    if (!state) throw new TeamWorkflowError('state-not-found')
    if (state.isDefault) throw new TeamWorkflowError('default-required')
    if (states.length <= 1) throw new TeamWorkflowError('last-state')
    const issues = await tx.issue.findMany({
      where: { tenantId, teamId, workflowStateId: id, deletedAt: null },
      select: {
        id: true,
        startedAt: true,
        completedAt: true,
        canceledAt: true,
      },
      orderBy: { id: 'asc' },
    })
    let moved = 0
    if (issues.length > 0) {
      if (!replacementStateId)
        throw new TeamWorkflowError('replacement-required')
      const replacement = states.find((s) => s.id === replacementStateId)
      if (!replacement || replacement.id === id)
        throw new TeamWorkflowError('replacement-invalid')
      for (const issue of issues) {
        await applyWorkflowStateMove(tx, issue.id, {
            workflowStateId: replacement.id,
            status: replacement.key,
            ...issueLifecycle(replacement.category, timestamp, {
              category: state.category,
              completedAt: issue.completedAt,
              canceledAt: issue.canceledAt,
            }),
            ...(replacement.category === 'started' && issue.startedAt === null
              ? { startedAt: timestamp }
              : {}),
            updatedAt: timestamp,
            revision: { increment: 1 },
        })
        await recordIssueActivity(tx, {
          id: generateId('issueEvent'),
          tenantId,
          issueId: issue.id,
          actorType: actor.type,
          actorId: actor.id,
          actorUserId: actor.type === 'user' ? actor.id : null,
          type: 'status-changed',
          fromValue: state.key,
          toValue: replacement.key,
          metadata: {
            reason: 'workflow-state-archived',
            workflowStateIdBefore: state.id,
            workflowStateIdAfter: replacement.id,
          },
          createdAt: timestamp,
        })
        moved += 1
      }
    }
    // Any Issue not matched above (soft-deleted) keeps its reference; the row is archived, not removed.
    await tx.workflowState.update({
      where: { id },
      data: { archivedAt: timestamp, updatedAt: timestamp },
    })
    return { moved }
  })
}
