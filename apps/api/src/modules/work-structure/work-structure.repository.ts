import {
  backfillIssueTypeReferences,
  createIssueTransaction,
} from '../issues/index.js'
import { prisma } from '../../db/index.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import {
  lockLiveGoal,
  type GoalLockMode,
  type GoalLockTransaction,
  type LockedLiveGoal,
} from './goal-lock.js'
import type { WorkStructurePreset } from './presets.js'
import { seedPresetCustomFields } from './preset-custom-fields.repository.js'

export {
  lockLiveGoal,
  type GoalLockMode,
  type GoalLockTransaction,
  type LockedLiveGoal,
}

export type WorkStructureTransaction = Omit<
  typeof prisma,
  '$connect' | '$disconnect' | '$extends' | '$on' | '$transaction' | '$use'
>

function db(transaction?: WorkStructureTransaction) {
  return transaction ?? prisma
}

export async function listWorkItemTypes(tenantId: string) {
  return prisma.workItemType.findMany({
    where: { tenantId, archivedAt: null },
    orderBy: [{ position: 'asc' }, { key: 'asc' }],
  })
}

export async function retrieveWorkItemType(tenantId: string, id: string) {
  return prisma.workItemType.findFirst({
    where: { tenantId, id, archivedAt: null },
  })
}

export async function retrieveWorkItemTypeByKey(tenantId: string, key: string) {
  return prisma.workItemType.findFirst({
    where: { tenantId, key, archivedAt: null },
  })
}

export async function retrieveDefaultWorkItemType(tenantId: string) {
  return prisma.workItemType.findFirst({
    where: { tenantId, archivedAt: null, isDefault: true },
    orderBy: [{ position: 'asc' }, { key: 'asc' }],
  })
}

export async function createWorkItemType(
  data: Parameters<typeof prisma.workItemType.create>[0]['data']
) {
  return prisma.workItemType.create({ data })
}

export async function createDefaultWorkItemType(
  tenantId: string,
  data: Parameters<typeof prisma.workItemType.create>[0]['data'],
  updatedAt: bigint
) {
  return prisma.$transaction(async (tx) => {
    await tx.workItemType.updateMany({
      where: { tenantId, archivedAt: null },
      data: { isDefault: false, updatedAt },
    })
    return tx.workItemType.create({ data: { ...data, isDefault: true } })
  })
}

export async function updateWorkItemType(
  tenantId: string,
  id: string,
  data: Parameters<typeof prisma.workItemType.update>[0]['data']
) {
  return prisma.workItemType.update({ where: { id }, data })
}

export async function updateDefaultWorkItemType(
  tenantId: string,
  id: string,
  data: Parameters<typeof prisma.workItemType.update>[0]['data'],
  updatedAt: bigint
) {
  return prisma.$transaction(async (tx) => {
    await tx.workItemType.updateMany({
      where: { tenantId, archivedAt: null },
      data: { isDefault: false, updatedAt },
    })
    return tx.workItemType.update({
      where: { id },
      data: { ...data, isDefault: true, updatedAt },
    })
  })
}

export async function archiveWorkItemType(
  tenantId: string,
  id: string,
  archivedAt: bigint
) {
  return prisma.workItemType.update({
    where: { id },
    data: { archivedAt, updatedAt: archivedAt },
  })
}

export async function countProjectsDefaultingToWorkItemType(tenantId: string, id: string) {
  return prisma.project.count({ where: { tenantId, defaultWorkItemTypeId: id, archivedAt: null } })
}

export async function countIssuesForWorkItemType(tenantId: string, id: string) {
  return prisma.issue.count({
    where: { tenantId, workItemTypeId: id, deletedAt: null },
  })
}

export async function listWorkflowStates(tenantId: string, teamId: string | null = null) {
  return prisma.workflowState.findMany({
    where: { tenantId, teamId, archivedAt: null },
    orderBy: [{ position: 'asc' }, { key: 'asc' }],
  })
}

/** Every live state in the tenant (defaults and Team-owned) with Team names. */
export async function listAllWorkflowStates(tenantId: string) {
  const states = await prisma.workflowState.findMany({
    where: { tenantId, archivedAt: null },
    orderBy: [{ position: 'asc' }, { key: 'asc' }],
  })
  const teamIds = [
    ...new Set(states.map((s) => s.teamId).filter((id): id is string => !!id)),
  ]
  const teams = teamIds.length
    ? await prisma.team.findMany({
        where: { tenantId, id: { in: teamIds } },
        select: { id: true, name: true },
      })
    : []
  return { states, teams }
}

export async function reorderWorkflowStates(
  tenantId: string,
  ids: readonly string[],
  categories: readonly string[],
  updatedAt: bigint
) {
  return prisma.$transaction(
    async (tx) => {
      const scope = { tenantId, teamId: null, archivedAt: null }
      const states = await tx.workflowState.findMany({ where: scope })
      const byId = new Map(states.map((state) => [state.id, state]))
      if (
        ids.length !== states.length ||
        new Set(ids).size !== states.length ||
        ids.some((id) => !byId.has(id))
      )
        return null

      let previousCategory = -1
      for (const id of ids) {
        const category = categories.indexOf(byId.get(id)!.category)
        if (category < 0 || category < previousCategory) return null
        previousCategory = category
      }
      const rows = []
      for (const [position, id] of ids.entries()) {
        const current = byId.get(id)!
        rows.push(
          current.position === position
            ? current
            : await tx.workflowState.update({
                where: {
                  tenantId_id: { tenantId, id },
                  teamId: null,
                  archivedAt: null,
                },
                data: { position, updatedAt },
              })
        )
      }
      return rows
    },
    { isolationLevel: 'Serializable' }
  )
}

export async function retrieveWorkflowState(tenantId: string, id: string) {
  return prisma.workflowState.findFirst({
    where: { tenantId, id, archivedAt: null },
  })
}

export async function retrieveWorkflowStateByKey(
  tenantId: string,
  key: string
) {
  return prisma.workflowState.findFirst({
    where: { tenantId, teamId: null, key, archivedAt: null },
  })
}

export async function retrieveDefaultWorkflowState(tenantId: string) {
  return prisma.workflowState.findFirst({
    where: { tenantId, teamId: null, archivedAt: null, isDefault: true },
    orderBy: [{ position: 'asc' }, { key: 'asc' }],
  })
}

export async function createWorkflowState(
  data: Parameters<typeof prisma.workflowState.create>[0]['data']
) {
  return prisma.workflowState.create({ data })
}

export async function createDefaultWorkflowState(
  tenantId: string,
  data: Parameters<typeof prisma.workflowState.create>[0]['data'],
  updatedAt: bigint
) {
  return prisma.$transaction(async (tx) => {
    await tx.workflowState.updateMany({
      where: { tenantId, teamId: null, archivedAt: null },
      data: { isDefault: false, updatedAt },
    })
    return tx.workflowState.create({ data: { ...data, isDefault: true } })
  })
}

export async function updateWorkflowState(
  tenantId: string,
  id: string,
  data: Parameters<typeof prisma.workflowState.update>[0]['data']
) {
  return prisma.workflowState.update({ where: { id }, data })
}

export async function updateDefaultWorkflowState(
  tenantId: string,
  id: string,
  data: Parameters<typeof prisma.workflowState.update>[0]['data'],
  updatedAt: bigint
) {
  return prisma.$transaction(async (tx) => {
    await tx.workflowState.updateMany({
      where: { tenantId, teamId: null, archivedAt: null },
      data: { isDefault: false, updatedAt },
    })
    return tx.workflowState.update({
      where: { id },
      data: { ...data, isDefault: true, updatedAt },
    })
  })
}

export async function archiveWorkflowState(
  tenantId: string,
  id: string,
  archivedAt: bigint
) {
  return prisma.workflowState.update({
    where: { id },
    data: { archivedAt, updatedAt: archivedAt },
  })
}

export async function countActiveWorkflowStates(tenantId: string) {
  return prisma.workflowState.count({ where: { tenantId, teamId: null, archivedAt: null } })
}

export async function countIssuesForWorkflowState(
  tenantId: string,
  id: string
) {
  return prisma.issue.count({
    where: { tenantId, workflowStateId: id, deletedAt: null },
  })
}

export async function listGoals(
  tenantId: string,
  projectId: string,
  status?: string,
  q?: string,
  ownership?: { teamId?: string; ownerUserId?: string }
) {
  return prisma.goal.findMany({
    where: {
      tenantId,
      projectId,
      deletedAt: null,
      ...(ownership?.teamId ? { teamId: ownership.teamId } : {}),
      ...(ownership?.ownerUserId ? { ownerUserId: ownership.ownerUserId } : {}),
      ...(status ? { status } : {}),
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { key: { contains: q, mode: 'insensitive' } },
              { summary: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    orderBy: [{ position: 'asc' }, { key: 'asc' }],
  })
}

export async function isGoalTeamAvailable(
  tenantId: string,
  projectId: string,
  teamId: string,
  transaction?: WorkStructureTransaction
) {
  return Boolean(await db(transaction).projectTeam.findFirst({
    where: { tenantId, projectId, teamId, team: { status: 'active', accessMode: 'open' } },
    select: { id: true },
  }))
}

export async function retrieveGoal(
  tenantId: string,
  id: string,
  transaction?: WorkStructureTransaction
) {
  return db(transaction).goal.findFirst({
    where: { tenantId, id, deletedAt: null },
  })
}

export async function lockGoalHierarchy(
  transaction: WorkStructureTransaction,
  projectId: string
) {
  // Serialize hierarchy changes so concurrent writes cannot create a third level or a cycle.
  await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`goal-hierarchy:${projectId}`}))`
}

export async function hasChildGoals(
  transaction: WorkStructureTransaction,
  tenantId: string,
  projectId: string,
  parentGoalId: string
) {
  const child = await transaction.goal.findFirst({
    where: { tenantId, projectId, parentGoalId, deletedAt: null },
    select: { id: true },
  })
  return child !== null
}

export async function retrieveGoalByKey(
  tenantId: string,
  projectId: string | null,
  key: string
) {
  return prisma.goal.findFirst({
    where: {
      tenantId,
      ...(projectId ? { projectId } : {}),
      key,
      deletedAt: null,
    },
  })
}

export async function createGoal(
  data: Parameters<typeof prisma.goal.create>[0]['data'],
  transaction?: WorkStructureTransaction
) {
  return db(transaction).goal.create({ data })
}

export async function updateGoal(
  tenantId: string,
  id: string,
  data: Parameters<typeof prisma.goal.update>[0]['data'],
  transaction?: WorkStructureTransaction
) {
  return db(transaction).goal.update({ where: { id, tenantId }, data })
}

export type GoalTransaction = {
  client: Prisma.TransactionClient
  updateGoal: (
    id: string,
    data: Parameters<typeof prisma.goal.update>[0]['data']
  ) => Promise<Awaited<ReturnType<typeof prisma.goal.update>>>
}

export async function transaction<T>(
  callback: (tx: GoalTransaction) => Promise<T>
): Promise<T> {
  return prisma.$transaction(async (txPrisma) =>
    callback({
      client: txPrisma,
      updateGoal: (id, data) => txPrisma.goal.update({ where: { id }, data }),
    })
  )
}

export type DeleteGoalRepositoryOptions = {
  clearIssues?: boolean
  actorUserId?: string | null
}

export type DeleteGoalRepositoryResult =
  | { status: 'deleted'; clearedIssueCount: number }
  | { status: 'not-found' }
  | { status: 'has-issues'; issueCount: number }

class GoalHasIssuesAbort extends Error {
  constructor(readonly issueCount: number) {
    super(`Goal still has ${issueCount} live Issue(s).`)
  }
}

class GoalNotFoundAbort extends Error {}

export async function deleteGoal(
  tenantId: string,
  projectId: string,
  id: string,
  deletedAt: bigint,
  options: DeleteGoalRepositoryOptions = {}
): Promise<DeleteGoalRepositoryResult> {
  try {
    return await transaction(async ({ client }) => {
      await lockGoalHierarchy(client, projectId)
      const current = await lockLiveGoal(client, tenantId, id, {
        projectId,
        mode: 'update',
      })
      if (!current) throw new GoalNotFoundAbort()
      const liveIssues = await client.issue.findMany({
        where: { tenantId, goalId: id, deletedAt: null },
        select: { id: true },
        orderBy: { id: 'asc' },
      })
      if (liveIssues.length > 0 && !options.clearIssues) {
        throw new GoalHasIssuesAbort(liveIssues.length)
      }
      let clearedIssueCount = 0
      if (liveIssues.length > 0 && options.clearIssues) {
        const issueTx = createIssueTransaction(client)
        for (const issue of liveIssues) {
          const locked = await issueTx.retrieveIssueForUpdate(
            tenantId,
            issue.id
          )
          if (!locked || locked.deletedAt !== null || locked.goalId !== id)
            continue
          await issueTx.updateIssue(issue.id, {
            goalId: null,
            updatedAt: deletedAt,
          })
          await issueTx.createEvent({
            id: generateId('issueEvent'),
            tenantId,
            issueId: issue.id,
            actorUserId: options.actorUserId ?? null,
            type: 'goal-changed',
            fromValue: id,
            toValue: null,
            createdAt: deletedAt,
          })
          clearedIssueCount += 1
        }
      }
      await client.goal.updateMany({
        where: { tenantId, projectId, parentGoalId: id, deletedAt: null },
        data: { parentGoalId: null, updatedAt: deletedAt },
      })
      await client.taskList.updateMany({
        where: { tenantId, projectId, goalId: id, deletedAt: null },
        data: { goalId: null, updatedAt: deletedAt },
      })
      await client.goal.update({
        where: { id, tenantId, projectId },
        data: { deletedAt, updatedAt: deletedAt },
      })
      return { status: 'deleted', clearedIssueCount }
    })
  } catch (error) {
    if (error instanceof GoalNotFoundAbort) return { status: 'not-found' }
    if (error instanceof GoalHasIssuesAbort)
      return { status: 'has-issues', issueCount: error.issueCount }
    throw error
  }
}

export async function listCycles(tenantId: string) {
  return prisma.cycle.findMany({
    where: { tenantId, deletedAt: null },
    orderBy: { startsAt: 'desc' },
  })
}

export async function retrieveCycle(tenantId: string, id: string) {
  return prisma.cycle.findFirst({ where: { tenantId, id, deletedAt: null } })
}

export async function listCustomFields(
  tenantId: string,
  transaction?: WorkStructureTransaction
) {
  return db(transaction).customField.findMany({
    where: { tenantId, archivedAt: null },
    include: { types: true },
    orderBy: [{ position: 'asc' }, { key: 'asc' }],
  })
}

export async function retrieveCustomField(
  tenantId: string,
  id: string,
  transaction?: WorkStructureTransaction
) {
  return db(transaction).customField.findFirst({
    where: { tenantId, id, archivedAt: null },
    include: { types: true },
  })
}

export async function retrieveCustomFieldByKey(tenantId: string, key: string) {
  return prisma.customField.findFirst({
    where: { tenantId, key, archivedAt: null },
    include: { types: true },
  })
}

export async function createCustomField(
  data: Parameters<typeof prisma.customField.create>[0]['data'],
  typeIds: string[]
) {
  return prisma.customField.create({
    data: {
      ...data,
      types: { createMany: { data: typeIds.map((typeId) => ({ typeId })) } },
    },
    include: { types: true },
  })
}

export async function updateCustomField(
  tenantId: string,
  id: string,
  data: Parameters<typeof prisma.customField.update>[0]['data'],
  typeIds?: string[]
) {
  return prisma.customField.update({
    where: { id },
    data: {
      ...data,
      ...(typeIds === undefined
        ? {}
        : {
            types: {
              deleteMany: {},
              createMany: { data: typeIds.map((typeId) => ({ typeId })) },
            },
          }),
    },
    include: { types: true },
  })
}

export async function archiveCustomField(
  tenantId: string,
  id: string,
  archivedAt: bigint
) {
  return prisma.customField.update({
    where: { id },
    data: { archivedAt, updatedAt: archivedAt },
  })
}

export async function listCustomFieldValues(
  tenantId: string,
  issueId: string,
  transaction?: WorkStructureTransaction
) {
  return db(transaction).customFieldValue.findMany({
    where: { tenantId, issueId },
    include: { field: { include: { types: true } } },
    orderBy: { field: { position: 'asc' } },
  })
}

export async function upsertCustomFieldValue(
  data: {
    id: string
    tenantId: string
    issueId: string
    fieldId: string
    stringValue: string | null
    integerValue: number | null
    decimalValue: string | null
    booleanValue: boolean | null
    dateValue: bigint | null
    selectKey: string | null
    selectKeys: string[]
    updatedBy: string | null
    createdAt: bigint
    updatedAt: bigint
  },
  transaction?: WorkStructureTransaction
) {
  return db(transaction).customFieldValue.upsert({
    where: {
      issueId_fieldId: { issueId: data.issueId, fieldId: data.fieldId },
    },
    create: data,
    update: {
      stringValue: data.stringValue,
      integerValue: data.integerValue,
      decimalValue: data.decimalValue,
      booleanValue: data.booleanValue,
      dateValue: data.dateValue,
      selectKey: data.selectKey,
      selectKeys: data.selectKeys,
      updatedBy: data.updatedBy,
      updatedAt: data.updatedAt,
    },
    include: { field: { include: { types: true } } },
  })
}

export async function clearCustomFieldValue(
  tenantId: string,
  issueId: string,
  fieldId: string,
  transaction?: WorkStructureTransaction
) {
  await db(transaction).customFieldValue.deleteMany({
    where: { tenantId, issueId, fieldId },
  })
}

/**
 * Maps a preset's rows into Prisma create shapes and delegates to
 * `seedMissing`. Lives in the repository (not the service) so it can be
 * reached without importing `work-structure.service.ts` — that file also
 * imports the projects and issues modules for unrelated resources, and both
 * reach the DB-connecting pool at module-eval time. `tenants.service.ts`
 * calls this directly to backfill a tenant with no work-structure rows on `ensure()`.
 */
export async function seedPreset(
  tenantId: string,
  preset: WorkStructurePreset
) {
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  await seedMissing(tenantId, {
    workItemTypes: preset.workItemTypes.map((item) => ({
      id: generateId('workItemType'),
      tenantId,
      ...item,
      description: null,
      archivedAt: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    })),
    workflowStates: preset.workflowStates.map((item) => ({
      id: generateId('workflowState'),
      tenantId,
      ...item,
      description: null,
      archivedAt: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    })),
    customFields: preset.customFields,
    timestamp,
  })
}

export async function seedMissing(
  tenantId: string,
  data: {
    workItemTypes: Array<
      Parameters<typeof prisma.workItemType.create>[0]['data']
    >
    workflowStates: Prisma.WorkflowStateCreateManyInput[]
    customFields: WorkStructurePreset['customFields']
    timestamp: bigint
  }
) {
  await prisma.$transaction(async (tx) => {
    for (const item of data.workItemTypes) {
      await tx.workItemType.upsert({
        where: { tenantId_key: { tenantId, key: item.key } },
        create: item,
        update: {},
      })
    }
    for (const item of data.workflowStates) {
      await tx.workflowState.createMany({ data: [item], skipDuplicates: true })
    }
    await seedPresetCustomFields(tx, tenantId, data.customFields, data.timestamp)
    await backfillIssueTypeReferences(tx, tenantId)
  })
}

export async function setGoalVisibility(
  id: string,
  clientVisible: boolean,
  updatedAt: bigint
) {
  return prisma.goal.update({
    where: { id },
    data: { clientVisible, updatedAt },
  })
}

export async function listVisibleGoals(
  tenantId: string,
  projectId: string,
  options: { limit: number; startingAfter?: string }
) {
  return prisma.goal.findMany({
    where: { tenantId, projectId, clientVisible: true, deletedAt: null },
    cursor: options.startingAfter ? { id: options.startingAfter } : undefined,
    skip: options.startingAfter ? 1 : 0,
    take: options.limit + 1,
    orderBy: [{ position: 'asc' }, { key: 'asc' }],
  })
}
