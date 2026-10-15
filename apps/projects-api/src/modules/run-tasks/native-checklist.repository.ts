import { prisma } from '../../db/index.js'
import { Prisma } from '../../db/generated/prisma/client.js'
import { generateId } from '../../platform/ids.js'

export function recordSnapshot(input: {
  tenantId: string
  runId: string
  sessionId: string
  snapshotHash: string
  items: Prisma.InputJsonValue
}) {
  const { tenantId, runId, sessionId, snapshotHash } = input
  return prisma.nativeChecklistSnapshot.upsert({
    where: {
      tenantId_runId_sessionId_snapshotHash: {
        tenantId,
        runId,
        sessionId,
        snapshotHash,
      },
    },
    update: { syncStatus: 'pending' },
    create: {
      ...input,
      id: generateId('nativeChecklistSnapshot'),
      syncStatus: 'pending',
      createdAt: BigInt(Math.floor(Date.now() / 1000)),
    },
  })
}

export function markSnapshot(id: string, syncStatus: string) {
  return prisma.nativeChecklistSnapshot.update({
    where: { id },
    data: { syncStatus },
  })
}

export function latestSnapshots(tenantId: string, runId: string) {
  return prisma.nativeChecklistSnapshot.findMany({
    where: { tenantId, runId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 20,
  })
}

export async function knownIdentities(
  tenantId: string,
  runId: string,
  sessionId: string,
  listId: string
) {
  const links = await prisma.runTaskSyncLink.findMany({
    where: {
      tenantId,
      harnessSessionId: sessionId,
      externalListId: listId,
      task: { attempts: { some: { runId } } },
    },
    include: { task: true },
  })
  return links.map((link) => ({
    taskId: link.taskId,
    externalTaskId: link.externalTaskId,
    title: link.task.title,
    activeForm: link.task.activeForm,
  }))
}
