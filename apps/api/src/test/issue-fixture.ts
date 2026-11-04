import { prisma } from '../db/index.js'
import type { Prisma } from '../db/generated/prisma/client.js'
import { seedPreset } from '../modules/work-structure/index.js'

type FixtureData = Omit<Prisma.IssueUncheckedCreateInput, 'workflowStateId'> & {
  workflowStateId?: string | null
}

/** Legacy DB fixtures now need the same required workflow/type references as real Issues. */
export async function createIssueFixture({ data }: { data: FixtureData }) {
  await seedPreset(data.tenantId, 'software-development')
  const state = data.workflowStateId
    ? await prisma.workflowState.findFirstOrThrow({
        where: { tenantId: data.tenantId, id: data.workflowStateId },
      })
    : await prisma.workflowState.findFirstOrThrow({
        where: { tenantId: data.tenantId, key: data.status ?? 'todo' },
      })
  const type = data.workItemTypeId
    ? null
    : await prisma.workItemType.findFirst({
        where: { tenantId: data.tenantId, key: data.typeKey ?? 'task' },
      })
  const prefix = data.identifier.replace(/-[0-9]+$/, '')
  await prisma.$executeRaw`
    INSERT INTO projects_issue_sequences (tenant_id, prefix, next_number) VALUES (${data.tenantId}, ${prefix}, ${data.number + 1})
    ON CONFLICT (tenant_id, prefix) DO UPDATE SET next_number = GREATEST(projects_issue_sequences.next_number, EXCLUDED.next_number)
  `
  return prisma.issue.create({
    data: {
      ...data,
      creatorActorType:
        data.creatorActorType ?? (data.creatorUserId ? 'user' : 'system'),
      creatorActorId: data.creatorActorId ?? data.creatorUserId ?? null,
      workflowStateId: state.id,
      workItemTypeId: data.workItemTypeId ?? type?.id,
      completedAt:
        state.category === 'completed'
          ? (data.completedAt ?? data.updatedAt)
          : null,
      canceledAt:
        state.category === 'canceled'
          ? (data.canceledAt ?? data.updatedAt)
          : null,
    },
  })
}
