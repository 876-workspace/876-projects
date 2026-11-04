import { prisma } from '../../db/index.js'

export async function goalProgress(tenantId: string, goalId: string) {
  const where = { tenantId, goalId, deletedAt: null }
  const [total, completed] = await Promise.all([
    prisma.issue.count({ where }),
    prisma.issue.count({
      where: {
        ...where,
        workflowState: { is: { category: 'completed' } },
      },
    }),
  ])

  return { total, completed }
}

export async function listGoalWorkspaceIssues(
  tenantId: string,
  goalId: string,
  options: { limit: number; startingAfter?: string }
) {
  const where = { tenantId, goalId, deletedAt: null }
  const rows = await prisma.issue.findMany({
    where,
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
    take: options.limit + 1,
    ...(options.startingAfter
      ? { cursor: { id: options.startingAfter }, skip: 1 }
      : {}),
    select: {
      id: true,
      identifier: true,
      title: true,
      summary: true,
      status: true,
      priority: true,
      assigneeUserId: true,
      parentIssueId: true,
      workflowState: { select: { name: true, category: true } },
      workItemType: { select: { name: true } },
      _count: { select: { children: true } },
    },
  })
  const hasMore = rows.length > options.limit
  const items = (hasMore ? rows.slice(0, options.limit) : rows).map((row) => ({
    id: row.id,
    identifier: row.identifier,
    title: row.title,
    summary: row.summary,
    status: row.status,
    stateName: row.workflowState?.name ?? null,
    stateCategory: row.workflowState?.category ?? null,
    typeName: row.workItemType?.name ?? null,
    assigneeUserId: row.assigneeUserId,
    priority: row.priority,
    parentIssueId: row.parentIssueId,
    subIssueCount: row._count.children,
  }))
  return {
    items,
    hasMore,
    nextCursor: hasMore ? (items.at(-1)?.id ?? null) : null,
  }
}

export async function listGoalComments(
  tenantId: string,
  goalId: string
) {
  return prisma.goalComment.findMany({
    where: { tenantId, goalId, deletedAt: null },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
}

export async function retrieveGoalComment(
  tenantId: string,
  goalId: string,
  id: string
) {
  return prisma.goalComment.findFirst({
    where: { tenantId, goalId, id, deletedAt: null },
  })
}

export async function createGoalComment(
  data: Parameters<typeof prisma.goalComment.create>[0]['data']
) {
  return prisma.goalComment.create({ data })
}

export async function updateGoalComment(
  id: string,
  body: string,
  updatedAt: bigint
) {
  return prisma.goalComment.update({
    where: { id },
    data: { body, updatedAt },
  })
}

export async function deleteGoalComment(id: string, deletedAt: bigint) {
  return prisma.goalComment.update({
    where: { id },
    data: { deletedAt, updatedAt: deletedAt },
  })
}

export async function listGoalEvents(
  tenantId: string,
  goalId: string
) {
  return prisma.goalEvent.findMany({
    where: { tenantId, goalId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  })
}

export async function createGoalEvent(
  data: Parameters<typeof prisma.goalEvent.create>[0]['data']
) {
  return prisma.goalEvent.create({ data })
}

export async function listGoalCustomFields(tenantId: string) {
  return prisma.goalCustomField.findMany({
    where: { tenantId, archivedAt: null },
    orderBy: [{ position: 'asc' }, { key: 'asc' }],
  })
}

export async function retrieveGoalCustomField(
  tenantId: string,
  id: string
) {
  return prisma.goalCustomField.findFirst({
    where: { tenantId, id, archivedAt: null },
  })
}

export async function retrieveGoalCustomFieldByKey(
  tenantId: string,
  key: string
) {
  return prisma.goalCustomField.findFirst({
    where: { tenantId, key, archivedAt: null },
  })
}

export async function createGoalCustomField(
  data: Parameters<typeof prisma.goalCustomField.create>[0]['data']
) {
  return prisma.goalCustomField.create({ data })
}

export async function updateGoalCustomField(
  id: string,
  data: Parameters<typeof prisma.goalCustomField.update>[0]['data']
) {
  return prisma.goalCustomField.update({ where: { id }, data })
}

export async function archiveGoalCustomField(
  id: string,
  archivedAt: bigint
) {
  return prisma.goalCustomField.update({
    where: { id },
    data: { archivedAt, updatedAt: archivedAt },
  })
}

export async function listGoalCustomFieldValues(
  tenantId: string,
  goalId: string
) {
  return prisma.goalCustomFieldValue.findMany({
    where: {
      tenantId,
      goalId,
      field: { is: { archivedAt: null } },
    },
    include: { field: true },
    orderBy: { field: { position: 'asc' } },
  })
}

export async function upsertGoalCustomFieldValue(data: {
  id: string
  tenantId: string
  goalId: string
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
}) {
  return prisma.goalCustomFieldValue.upsert({
    where: {
      goalId_fieldId: {
        goalId: data.goalId,
        fieldId: data.fieldId,
      },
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
    include: { field: true },
  })
}

export async function clearGoalCustomFieldValue(
  tenantId: string,
  goalId: string,
  fieldId: string
) {
  await prisma.goalCustomFieldValue.deleteMany({
    where: { tenantId, goalId, fieldId },
  })
}

export async function setGoalCommentVisibility(
  id: string,
  clientVisible: boolean,
  updatedAt: bigint
) {
  return prisma.goalComment.update({
    where: { id },
    data: { clientVisible, updatedAt },
  })
}
