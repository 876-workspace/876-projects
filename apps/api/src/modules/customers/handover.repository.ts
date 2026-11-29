import type {
  Approval,
  Engagement,
  HandoverChecklistItem,
  Prisma,
  PrismaClient,
} from '../../db/generated/prisma/client.js'

export interface IncompleteHandoverItemSummary {
  id: string
  category: string
  title: string
  status: string
}

export interface HandoverGateCountClient {
  handoverChecklistItem: {
    count(args: {
      where: {
        tenantId: string
        engagementId: string
        required: true
        status: { notIn: string[] }
      }
    }): PromiseLike<number>
  }
}

export interface HandoverGateListClient {
  handoverChecklistItem: {
    findMany(args: {
      where: {
        tenantId: string
        engagementId: string
        required: true
        status: { notIn: string[] }
      }
      orderBy: Array<{ createdAt?: 'asc' | 'desc'; id?: 'asc' | 'desc' }>
      select: {
        id: true
        category: true
        title: true
        status: true
      }
    }): PromiseLike<IncompleteHandoverItemSummary[]>
  }
}

export interface HandoverRepositoryTransactionPrisma {
  handoverChecklistItem: {
    findMany(args: {
      where: {
        tenantId: string
        engagementId: string
        required?: boolean
        status?: { notIn: string[] }
      }
      orderBy?: Array<{ createdAt?: 'asc' | 'desc'; id?: 'asc' | 'desc' }>
    }): Promise<HandoverChecklistItem[]>
    findFirst(args: {
      where: { id: string; tenantId: string }
    }): Promise<HandoverChecklistItem | null>
    count(args: {
      where: {
        tenantId: string
        engagementId: string
        required?: boolean
        status?: { notIn: string[] }
      }
    }): Promise<number>
    create(args: {
      data: {
        id: string
        tenantId: string
        engagementId: string
        category: string
        title: string
        status: string
        required: boolean
        vaultPointer: string | null
        documentationUrl: string | null
        projectsDocId: string | null
        storageFileId: string | null
        notes: string | null
        completedByUserId: string | null
        completedAt: bigint | null
        createdAt: bigint
        updatedAt: bigint
      }
    }): Promise<HandoverChecklistItem>
    updateMany(args: {
      where: {
        id: string
        tenantId: string
        revision?: number
      }
      data: {
        category?: string
        title?: string
        status?: string
        required?: boolean
        vaultPointer?: string | null
        documentationUrl?: string | null
        projectsDocId?: string | null
        storageFileId?: string | null
        notes?: string | null
        completedByUserId?: string | null
        completedAt?: bigint | null
        updatedAt: bigint
        revision?: { increment: number }
      }
    }): Promise<{ count: number }>
    deleteMany(args: {
      where: { id: string; tenantId: string }
    }): Promise<{ count: number }>
  }
}

export interface HandoverRepositoryPrisma
  extends HandoverRepositoryTransactionPrisma {
  engagement: {
    findFirst(args: {
      where: { id: string; tenantId: string }
      select: { id: true; tenantId: true; status: true }
    }): Promise<Pick<Engagement, 'id' | 'tenantId' | 'status'> | null>
  }
  approval: {
    findMany(args: {
      where: {
        tenantId: string
        subjectType: string
        subjectId: string
      }
      orderBy?: Array<{ requestedAt?: 'asc' | 'desc'; id?: 'asc' | 'desc' }>
    }): Promise<Approval[]>
  }
  $transaction<T>(
    fn: (tx: HandoverRepositoryTransactionPrisma) => Promise<T>
  ): Promise<T>
}

export async function hasIncompleteRequiredHandoverItems(
  prisma: PrismaClient | Prisma.TransactionClient | HandoverGateCountClient,
  tenantId: string,
  engagementId: string
): Promise<boolean> {
  const client = prisma as HandoverGateCountClient
  const count = await client.handoverChecklistItem.count({
    where: {
      tenantId,
      engagementId,
      required: true,
      status: { notIn: ['completed', 'not_applicable'] },
    },
  })
  return count > 0
}

export async function listIncompleteRequiredHandoverItems(
  prisma: PrismaClient | Prisma.TransactionClient | HandoverGateListClient,
  tenantId: string,
  engagementId: string
): Promise<IncompleteHandoverItemSummary[]> {
  const client = prisma as HandoverGateListClient
  const rows = await client.handoverChecklistItem.findMany({
    where: {
      tenantId,
      engagementId,
      required: true,
      status: { notIn: ['completed', 'not_applicable'] },
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      category: true,
      title: true,
      status: true,
    },
  })
  return rows.map((row) => ({
    id: row.id,
    category: row.category,
    title: row.title,
    status: row.status,
  }))
}

export async function findEngagementForHandover(
  prisma: Pick<HandoverRepositoryPrisma, 'engagement'>,
  tenantId: string,
  engagementId: string
): Promise<Pick<Engagement, 'id' | 'tenantId' | 'status'> | null> {
  return prisma.engagement.findFirst({
    where: { id: engagementId, tenantId },
    select: { id: true, tenantId: true, status: true },
  })
}

export async function listHandoverItems(
  prisma: Pick<HandoverRepositoryPrisma, 'handoverChecklistItem'>,
  tenantId: string,
  engagementId: string
): Promise<HandoverChecklistItem[]> {
  return prisma.handoverChecklistItem.findMany({
    where: { tenantId, engagementId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
}

export async function findHandoverItemById(
  prisma: Pick<HandoverRepositoryPrisma, 'handoverChecklistItem'>,
  tenantId: string,
  itemId: string
): Promise<HandoverChecklistItem | null> {
  return prisma.handoverChecklistItem.findFirst({
    where: { id: itemId, tenantId },
  })
}

export async function findLatestHandoverApproval(
  prisma: Pick<HandoverRepositoryPrisma, 'approval'>,
  tenantId: string,
  engagementId: string,
  currentHash: string
): Promise<Approval | null> {
  const rows = await prisma.approval.findMany({
    where: {
      tenantId,
      subjectType: 'handover',
      subjectId: engagementId,
    },
    orderBy: [{ requestedAt: 'desc' }, { id: 'desc' }],
  })
  if (rows.length === 0) return null

  const sorted = [...rows].sort((a, b) => {
    if (a.requestedAt !== b.requestedAt) {
      return a.requestedAt > b.requestedAt ? -1 : 1
    }
    const aMatches = a.subjectHash === currentHash ? 1 : 0
    const bMatches = b.subjectHash === currentHash ? 1 : 0
    if (aMatches !== bMatches) {
      return bMatches - aMatches
    }
    const aDecided = a.decidedAt ?? 0n
    const bDecided = b.decidedAt ?? 0n
    if (aDecided !== bDecided) {
      return aDecided > bDecided ? -1 : 1
    }
    if (a.id !== b.id) {
      return a.id > b.id ? -1 : 1
    }
    return 0
  })

  return sorted[0] ?? null
}

export interface CreateHandoverItemRecord {
  id: string
  tenantId: string
  engagementId: string
  category: string
  title: string
  status: string
  required: boolean
  vaultPointer: string | null
  documentationUrl: string | null
  projectsDocId: string | null
  storageFileId: string | null
  notes: string | null
  completedByUserId: string | null
  completedAt: bigint | null
  nowDb: bigint
}

export async function createHandoverItemRecord(
  prisma: Pick<HandoverRepositoryTransactionPrisma, 'handoverChecklistItem'>,
  input: CreateHandoverItemRecord
): Promise<HandoverChecklistItem> {
  return prisma.handoverChecklistItem.create({
    data: {
      id: input.id,
      tenantId: input.tenantId,
      engagementId: input.engagementId,
      category: input.category,
      title: input.title,
      status: input.status,
      required: input.required,
      vaultPointer: input.vaultPointer,
      documentationUrl: input.documentationUrl,
      projectsDocId: input.projectsDocId,
      storageFileId: input.storageFileId,
      notes: input.notes,
      completedByUserId: input.completedByUserId,
      completedAt: input.completedAt,
      createdAt: input.nowDb,
      updatedAt: input.nowDb,
    },
  })
}

export async function initializeHandoverItemsInTransaction(
  prisma: HandoverRepositoryPrisma,
  tenantId: string,
  engagementId: string,
  seedItems: readonly CreateHandoverItemRecord[]
): Promise<HandoverChecklistItem[]> {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.handoverChecklistItem.findMany({
      where: { tenantId, engagementId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    })
    if (existing.length > 0) {
      return existing
    }

    for (const item of seedItems) {
      await createHandoverItemRecord(tx, item)
    }
    return tx.handoverChecklistItem.findMany({
      where: { tenantId, engagementId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    })
  })
}

export interface UpdateHandoverItemPatch {
  category?: string
  title?: string
  status?: string
  required?: boolean
  vaultPointer?: string | null
  documentationUrl?: string | null
  projectsDocId?: string | null
  storageFileId?: string | null
  notes?: string | null
  completedByUserId?: string | null
  completedAt?: bigint | null
  updatedAt: bigint
}

export type UpdateHandoverItemResult =
  | { status: 'ok'; row: HandoverChecklistItem }
  | { status: 'not_found' }
  | { status: 'conflict' }

export async function updateHandoverItemRecord(
  prisma: Pick<HandoverRepositoryPrisma, 'handoverChecklistItem'>,
  tenantId: string,
  itemId: string,
  expectedRevision: number,
  patch: UpdateHandoverItemPatch
): Promise<UpdateHandoverItemResult> {
  const updated = await prisma.handoverChecklistItem.updateMany({
    where: {
      id: itemId,
      tenantId,
      revision: expectedRevision,
    },
    data: { ...patch, revision: { increment: 1 } },
  })

  if (updated.count === 0) {
    const stillExists = await prisma.handoverChecklistItem.findFirst({
      where: { id: itemId, tenantId },
    })
    return stillExists ? { status: 'conflict' } : { status: 'not_found' }
  }

  const row = await prisma.handoverChecklistItem.findFirst({
    where: { id: itemId, tenantId },
  })
  return row ? { status: 'ok', row } : { status: 'not_found' }
}

export async function deleteHandoverItemRecord(
  prisma: Pick<HandoverRepositoryPrisma, 'handoverChecklistItem'>,
  tenantId: string,
  itemId: string
): Promise<boolean> {
  const res = await prisma.handoverChecklistItem.deleteMany({
    where: { id: itemId, tenantId },
  })
  return res.count > 0
}
