import type {
  Deliverable,
  Engagement,
  EngagementProject,
  Prisma,
  PrismaClient,
} from '../../db/generated/prisma/client.js';
import type { DeliverableStatus } from './deliverables.schemas.js';

export interface DeliverablesRepositoryPrisma {
  tenant: PrismaClient['tenant'];
  project: PrismaClient['project'];
  goal: PrismaClient['goal'];
  release: PrismaClient['release'];
  issue: PrismaClient['issue'];
  engagement: {
    findFirst(args: {
      where: { id: string; tenantId: string };
      select: { id: true; tenantId: true; status: true };
    }): Promise<Pick<Engagement, 'id' | 'tenantId' | 'status'> | null>;
  };
  engagementProject: {
    findFirst(args: {
      where: { tenantId: string; engagementId: string; projectId: string };
      select: {
        tenantId: true;
        engagementId: true;
        projectId: true;
        role: true;
      };
    }): Promise<Pick<
      EngagementProject,
      'tenantId' | 'engagementId' | 'projectId' | 'role'
    > | null>;
  };
  deliverable: {
    findFirst(args: {
      where: { id: string; tenantId: string };
    }): Promise<Deliverable | null>;
    findMany(args: {
      where: Prisma.DeliverableWhereInput;
      orderBy:
        | Prisma.DeliverableOrderByWithRelationInput
        | Prisma.DeliverableOrderByWithRelationInput[];
      take: number;
      skip: number;
    }): Promise<Deliverable[]>;
    count(args: { where: Prisma.DeliverableWhereInput }): Promise<number>;
    create(args: {
      data: {
        id: string;
        tenantId: string;
        engagementId: string;
        projectId: string;
        goalId: string | null;
        releaseId: string | null;
        name: string;
        description: string;
        status: string;
        targetAt: bigint | null;
        acceptanceApprovalId: string | null;
        previewUrl: string | null;
        createdAt: bigint;
        updatedAt: bigint;
      };
    }): Promise<Deliverable>;
    updateMany(args: {
      where: Prisma.DeliverableWhereInput;
      data: Prisma.DeliverableUpdateManyMutationInput;
    }): Promise<{ count: number }>;
  };
}

export async function findEngagementForDeliverable(
  prisma: Pick<DeliverablesRepositoryPrisma, 'engagement'>,
  tenantId: string,
  engagementId: string,
): Promise<Pick<Engagement, 'id' | 'tenantId' | 'status'> | null> {
  return prisma.engagement.findFirst({
    where: { id: engagementId, tenantId },
    select: { id: true, tenantId: true, status: true },
  });
}

export async function findEngagementProjectLink(
  prisma: Pick<DeliverablesRepositoryPrisma, 'engagementProject'>,
  tenantId: string,
  engagementId: string,
  projectId: string,
): Promise<Pick<
  EngagementProject,
  'tenantId' | 'engagementId' | 'projectId' | 'role'
> | null> {
  return prisma.engagementProject.findFirst({
    where: { tenantId, engagementId, projectId },
    select: {
      tenantId: true,
      engagementId: true,
      projectId: true,
      role: true,
    },
  });
}

export async function findDeliverableById(
  prisma: Pick<DeliverablesRepositoryPrisma, 'deliverable'>,
  tenantId: string,
  deliverableId: string,
): Promise<Deliverable | null> {
  return prisma.deliverable.findFirst({
    where: { id: deliverableId, tenantId },
  });
}

export interface ListDeliverablesFilter {
  tenantId: string;
  engagementId?: string;
  projectId?: string;
  goalId?: string;
  releaseId?: string;
  status?: DeliverableStatus;
  limit: number;
  offset: number;
}

export async function listDeliverables(
  prisma: Pick<DeliverablesRepositoryPrisma, 'deliverable'>,
  filter: ListDeliverablesFilter,
): Promise<{ items: Deliverable[]; totalCount: number; hasMore: boolean }> {
  const where: Prisma.DeliverableWhereInput = {
    tenantId: filter.tenantId,
    ...(filter.engagementId !== undefined
      ? { engagementId: filter.engagementId }
      : {}),
    ...(filter.projectId !== undefined ? { projectId: filter.projectId } : {}),
    ...(filter.goalId !== undefined ? { goalId: filter.goalId } : {}),
    ...(filter.releaseId !== undefined ? { releaseId: filter.releaseId } : {}),
    ...(filter.status !== undefined ? { status: filter.status } : {}),
  };

  const [items, totalCount] = await Promise.all([
    prisma.deliverable.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: filter.limit,
      skip: filter.offset,
    }),
    prisma.deliverable.count({ where }),
  ]);

  return {
    items,
    totalCount,
    hasMore: filter.offset + items.length < totalCount,
  };
}

export interface CreateDeliverableRecord {
  id: string;
  tenantId: string;
  engagementId: string;
  projectId: string;
  goalId: string | null;
  releaseId: string | null;
  name: string;
  description: string;
  targetAt: bigint | null;
  previewUrl: string | null;
  nowDb: bigint;
}

export async function createDeliverableRecord(
  prisma: Pick<DeliverablesRepositoryPrisma, 'deliverable'>,
  input: CreateDeliverableRecord,
): Promise<Deliverable> {
  return prisma.deliverable.create({
    data: {
      id: input.id,
      tenantId: input.tenantId,
      engagementId: input.engagementId,
      projectId: input.projectId,
      goalId: input.goalId,
      releaseId: input.releaseId,
      name: input.name,
      description: input.description,
      status: 'planned',
      targetAt: input.targetAt,
      acceptanceApprovalId: null,
      previewUrl: input.previewUrl,
      createdAt: input.nowDb,
      updatedAt: input.nowDb,
    },
  });
}

export interface UpdateDeliverablePatch {
  projectId?: string;
  goalId?: string | null;
  releaseId?: string | null;
  name?: string;
  description?: string;
  targetAt?: bigint | null;
  previewUrl?: string | null;
  updatedAt: bigint;
}

export type UpdateDeliverableResult =
  | { status: 'ok'; row: Deliverable }
  | { status: 'not_found' }
  | { status: 'accepted_immutable' };

export async function updateDeliverableRecord(
  prisma: Pick<DeliverablesRepositoryPrisma, 'deliverable'>,
  tenantId: string,
  deliverableId: string,
  patch: UpdateDeliverablePatch,
): Promise<UpdateDeliverableResult> {
  const updated = await prisma.deliverable.updateMany({
    where: {
      id: deliverableId,
      tenantId,
      status: { not: 'accepted' },
    },
    data: {
      ...(patch.projectId !== undefined ? { projectId: patch.projectId } : {}),
      ...(patch.goalId !== undefined ? { goalId: patch.goalId } : {}),
      ...(patch.releaseId !== undefined ? { releaseId: patch.releaseId } : {}),
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.description !== undefined
        ? { description: patch.description }
        : {}),
      ...(patch.targetAt !== undefined ? { targetAt: patch.targetAt } : {}),
      ...(patch.previewUrl !== undefined
        ? { previewUrl: patch.previewUrl }
        : {}),
      updatedAt: patch.updatedAt,
    },
  });

  if (updated.count === 0) {
    const existing = await prisma.deliverable.findFirst({
      where: { id: deliverableId, tenantId },
    });
    if (!existing) {
      return { status: 'not_found' };
    }
    return { status: 'accepted_immutable' };
  }

  const row = await prisma.deliverable.findFirst({
    where: { id: deliverableId, tenantId },
  });
  if (!row) {
    return { status: 'not_found' };
  }

  return { status: 'ok', row };
}

export type TransitionDeliverableResult =
  | { status: 'ok'; row: Deliverable }
  | { status: 'not_found' }
  | { status: 'conflict'; row: Deliverable };

export async function transitionDeliverableStatusRecord(
  prisma: Pick<DeliverablesRepositoryPrisma, 'deliverable'>,
  tenantId: string,
  deliverableId: string,
  expectedCurrentStatus: DeliverableStatus,
  nextStatus: DeliverableStatus,
  updatedAt: bigint,
): Promise<TransitionDeliverableResult> {
  const updated = await prisma.deliverable.updateMany({
    where: {
      id: deliverableId,
      tenantId,
      status: expectedCurrentStatus,
    },
    data: {
      status: nextStatus,
      updatedAt,
    },
  });

  if (updated.count === 0) {
    const existing = await prisma.deliverable.findFirst({
      where: { id: deliverableId, tenantId },
    });
    if (!existing) {
      return { status: 'not_found' };
    }
    return { status: 'conflict', row: existing };
  }

  const row = await prisma.deliverable.findFirst({
    where: { id: deliverableId, tenantId },
  });
  if (!row) {
    return { status: 'not_found' };
  }

  return { status: 'ok', row };
}

export interface UnacceptedDeliverableSummary {
  id: string;
  name: string;
  status: string;
}

export interface ListUnacceptedDeliverablesClient {
  deliverable: {
    findMany(args: {
      where: {
        tenantId: string;
        engagementId: string;
        status: { not: string };
      };
      select?: { id: true; name: true; status: true };
      orderBy?:
        | Prisma.DeliverableOrderByWithRelationInput
        | Prisma.DeliverableOrderByWithRelationInput[];
    }): PromiseLike<UnacceptedDeliverableSummary[]>;
  };
}

/**
 * Engagement close gate helper: lists any deliverables on `engagementId`
 * within `tenantId` whose status is not `'accepted'`.
 */
export async function listUnacceptedDeliverables(
  prisma:
    | PrismaClient
    | Prisma.TransactionClient
    | ListUnacceptedDeliverablesClient,
  tenantId: string,
  engagementId: string,
): Promise<UnacceptedDeliverableSummary[]> {
  const client = prisma as ListUnacceptedDeliverablesClient;
  const rows = await client.deliverable.findMany({
    where: {
      tenantId,
      engagementId,
      status: { not: 'accepted' },
    },
    select: {
      id: true,
      name: true,
      status: true,
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    status: row.status,
  }));
}

export async function hasUnacceptedDeliverables(
  prisma:
    | PrismaClient
    | Prisma.TransactionClient
    | ListUnacceptedDeliverablesClient,
  tenantId: string,
  engagementId: string,
): Promise<boolean> {
  const unaccepted = await listUnacceptedDeliverables(
    prisma,
    tenantId,
    engagementId,
  );
  return unaccepted.length > 0;
}
