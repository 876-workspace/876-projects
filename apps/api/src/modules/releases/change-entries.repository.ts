import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import type { ProjectActor } from '../projects/project-activity.js'
import { recordReleaseEvents } from './releases.activity.js'
import type { CreateChangeEntryInput } from './releases.schemas.js'
import type { ChangeEntryRow } from './releases.serializers.js'

const PENDING_LIMIT = 500

export async function createEntry(
  tenantId: string,
  projectId: string,
  releaseUnitId: string,
  input: CreateChangeEntryInput,
  now: bigint,
  actor: ProjectActor,
  executionId: string | null
): Promise<ChangeEntryRow> {
  return prisma.$transaction(async (tx) => {
    const row = await tx.changeEntry.create({
      data: {
        id: generateId('changeEntry'),
        tenantId,
        releaseUnitId,
        releaseId: null,
        bump: input.breaking ? 'minor' : input.bump,
        category: input.category,
        summary: input.summary,
        userVisible: input.userVisible,
        breaking: input.breaking,
        migration: input.migration ?? null,
        source: input.source,
        commitSha: input.commitSha ?? null,
        pullRequestUrl: input.pullRequestUrl ?? null,
        issueId: input.issueId ?? null,
        executionId: input.executionId ?? null,
        createdByUserId: actor.type === 'user' ? actor.id : null,
        createdByExecutionId: executionId,
        createdAt: now,
      },
    })
    await recordReleaseEvents(tx, {
      tenantId,
      projectId,
      releaseId: null,
      actor,
      createdAt: now,
      events: [
        {
          type: 'change_entry_created',
          to: input.summary,
          metadata: { releaseUnitId, changeEntryId: row.id },
        },
      ],
    })
    return row as ChangeEntryRow
  })
}

export async function listUnreleased(
  tenantId: string,
  releaseUnitId: string
): Promise<ChangeEntryRow[]> {
  return (await prisma.changeEntry.findMany({
    where: { tenantId, releaseUnitId, releaseId: null },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: PENDING_LIMIT,
  })) as ChangeEntryRow[]
}

export async function listForRelease(
  tenantId: string,
  releaseId: string
): Promise<ChangeEntryRow[]> {
  return (await prisma.changeEntry.findMany({
    where: { tenantId, releaseId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: PENDING_LIMIT,
  })) as ChangeEntryRow[]
}

export async function listForUnit(
  tenantId: string,
  releaseUnitId: string
): Promise<ChangeEntryRow[]> {
  return (await prisma.changeEntry.findMany({
    where: { tenantId, releaseUnitId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: PENDING_LIMIT,
  })) as ChangeEntryRow[]
}
