import type { ClientRequest, Prisma, PrismaClient } from '../../db/generated/prisma/client.js';
import { generateId } from './kernel/ids.js';
import { nowUnixSeconds, toDbUnixSeconds } from './kernel/timestamps.js';
import { isPrismaUniqueViolation } from './customers.repository.js';
import type { ClientRequestClassification, ClientRequestDisposition } from './requests.schemas.js';

const MAX_NUMBER_ALLOCATION_ATTEMPTS = 5;

export interface HasPendingClientRequestsClient {
  clientRequest: {
    count(args: {
      where: {
        tenantId: string;
        engagementId: string;
        disposition: string;
      };
    }): PromiseLike<number>;
  };
}

export interface CreateDirectClientRequestRecordInput {
  tenantId: string;
  billingCustomerId: string;
  subject: string;
  body: string;
  requesterContactId: string | null;
  engagementId: string | null;
  projectId: string | null;
  classification: ClientRequestClassification;
}

export interface FindOrCreateCrmClientRequestInput {
  tenantId: string;
  crmRequestId: string;
  billingCustomerId: string;
  requesterContactId: string | null;
  engagementId: string | null;
  projectId: string | null;
  classification: ClientRequestClassification;
}

export interface FindOrCreateCrmClientRequestResult {
  request: ClientRequest;
  created: boolean;
}

export interface ListClientRequestsFilter {
  tenantId: string;
  engagementId?: string | undefined;
  billingCustomerId?: string | undefined;
  disposition?: ClientRequestDisposition | undefined;
  classification?: ClientRequestClassification | undefined;
  limit: number;
  offset: number;
}

export interface UpdateClientRequestRecordData {
  subject?: string | undefined;
  body?: string | undefined;
  requesterContactId?: string | null | undefined;
  engagementId?: string | null | undefined;
  projectId?: string | null | undefined;
  classification?: ClientRequestClassification | undefined;
}

export interface ApplyClientRequestDispositionData {
  disposition: ClientRequestDisposition;
  duplicateOfId: string | null;
  changeOrderId: string | null;
  engagementId?: string | null | undefined;
  decidedByUserId: string | null;
  decidedAt: bigint | null;
}

export interface EngagementRequestSummary {
  id: string;
  tenantId: string;
  billingCustomerId: string;
  status: string;
}

export interface ChangeOrderRequestSummary {
  id: string;
  tenantId: string;
  engagementId: string;
  status: string;
}

async function nextClientRequestNumber(
  tx: Prisma.TransactionClient,
  tenantId: string,
): Promise<number> {
  const result = await tx.clientRequest.aggregate({
    where: { tenantId },
    _max: { number: true },
  });
  return (result._max.number ?? 0) + 1;
}

export async function createDirectClientRequest(
  prisma: PrismaClient,
  input: CreateDirectClientRequestRecordInput,
): Promise<ClientRequest> {
  for (let attempt = 0; attempt < MAX_NUMBER_ALLOCATION_ATTEMPTS; attempt += 1) {
    try {
      return await prisma.$transaction(async (tx) => {
        const number = await nextClientRequestNumber(tx, input.tenantId);
        const now = toDbUnixSeconds(nowUnixSeconds());
        return tx.clientRequest.create({
          data: {
            id: generateId('clientRequest'),
            tenantId: input.tenantId,
            number,
            billingCustomerId: input.billingCustomerId,
            crmRequestId: null,
            subject: input.subject,
            body: input.body,
            requesterContactId: input.requesterContactId,
            engagementId: input.engagementId,
            projectId: input.projectId,
            classification: input.classification,
            disposition: 'pending',
            duplicateOfId: null,
            changeOrderId: null,
            decidedByUserId: null,
            decidedAt: null,
            createdAt: now,
            updatedAt: now,
          },
        });
      });
    } catch (error) {
      if (isPrismaUniqueViolation(error) && attempt < MAX_NUMBER_ALLOCATION_ATTEMPTS - 1) {
        continue;
      }
      throw error;
    }
  }

  throw new Error('Exhausted attempts allocating client request number.');
}

/**
 * Idempotently looks up or creates a CRM-backed `ClientRequest` keyed on
 * `(tenantId, crmRequestId)`. Never copies `subject` or `body` (D06).
 * Conflict recovery runs outside `$transaction` so PostgreSQL aborted tx
 * state never prevents reading the winning row.
 */
export async function findOrCreateCrmClientRequest(
  prisma: PrismaClient,
  input: FindOrCreateCrmClientRequestInput,
): Promise<FindOrCreateCrmClientRequestResult> {
  const existing = await findClientRequestByCrmRequestId(
    prisma,
    input.tenantId,
    input.crmRequestId,
  );
  if (existing) {
    return { request: existing, created: false };
  }

  for (let attempt = 0; attempt < MAX_NUMBER_ALLOCATION_ATTEMPTS; attempt += 1) {
    try {
      return await prisma.$transaction(async (tx) => {
        const existingInTx = await tx.clientRequest.findUnique({
          where: {
            tenantId_crmRequestId: {
              tenantId: input.tenantId,
              crmRequestId: input.crmRequestId,
            },
          },
        });
        if (existingInTx) {
          return { request: existingInTx, created: false };
        }

        const number = await nextClientRequestNumber(tx, input.tenantId);
        const now = toDbUnixSeconds(nowUnixSeconds());
        const created = await tx.clientRequest.create({
          data: {
            id: generateId('clientRequest'),
            tenantId: input.tenantId,
            number,
            billingCustomerId: input.billingCustomerId,
            crmRequestId: input.crmRequestId,
            subject: null,
            body: null,
            requesterContactId: input.requesterContactId,
            engagementId: input.engagementId,
            projectId: input.projectId,
            classification: input.classification,
            disposition: 'pending',
            duplicateOfId: null,
            changeOrderId: null,
            decidedByUserId: null,
            decidedAt: null,
            createdAt: now,
            updatedAt: now,
          },
        });
        return { request: created, created: true };
      });
    } catch (error) {
      if (isPrismaUniqueViolation(error)) {
        const existingAfterConflict = await findClientRequestByCrmRequestId(
          prisma,
          input.tenantId,
          input.crmRequestId,
        );
        if (existingAfterConflict) {
          return { request: existingAfterConflict, created: false };
        }
        if (attempt < MAX_NUMBER_ALLOCATION_ATTEMPTS - 1) {
          continue;
        }
      }
      throw error;
    }
  }

  throw new Error('Exhausted attempts allocating CRM client request number.');
}

export async function findClientRequestById(
  prisma: PrismaClient,
  tenantId: string,
  requestId: string,
): Promise<ClientRequest | null> {
  return prisma.clientRequest.findFirst({
    where: {
      id: requestId,
      tenantId,
    },
  });
}

export async function findClientRequestByCrmRequestId(
  prisma: PrismaClient,
  tenantId: string,
  crmRequestId: string,
): Promise<ClientRequest | null> {
  return prisma.clientRequest.findUnique({
    where: {
      tenantId_crmRequestId: {
        tenantId,
        crmRequestId,
      },
    },
  });
}

export async function listClientRequests(
  prisma: PrismaClient,
  filter: ListClientRequestsFilter,
): Promise<{ items: ClientRequest[]; totalCount: number }> {
  const where: Prisma.ClientRequestWhereInput = {
    tenantId: filter.tenantId,
  };

  if (filter.engagementId !== undefined) {
    where.engagementId = filter.engagementId;
  }
  if (filter.billingCustomerId !== undefined) {
    where.billingCustomerId = filter.billingCustomerId;
  }
  if (filter.disposition !== undefined) {
    where.disposition = filter.disposition;
  }
  if (filter.classification !== undefined) {
    where.classification = filter.classification;
  }

  const [items, totalCount] = await Promise.all([
    prisma.clientRequest.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { number: 'desc' }],
      take: filter.limit,
      skip: filter.offset,
    }),
    prisma.clientRequest.count({ where }),
  ]);

  return { items, totalCount };
}

export async function updateClientRequest(
  prisma: PrismaClient,
  tenantId: string,
  requestId: string,
  data: UpdateClientRequestRecordData,
): Promise<ClientRequest> {
  const updateData: Prisma.ClientRequestUncheckedUpdateInput = {
    updatedAt: toDbUnixSeconds(nowUnixSeconds()),
  };

  if (data.subject !== undefined) {
    updateData.subject = data.subject;
  }
  if (data.body !== undefined) {
    updateData.body = data.body;
  }
  if (data.requesterContactId !== undefined) {
    updateData.requesterContactId = data.requesterContactId;
  }
  if (data.engagementId !== undefined) {
    updateData.engagementId = data.engagementId;
  }
  if (data.projectId !== undefined) {
    updateData.projectId = data.projectId;
  }
  if (data.classification !== undefined) {
    updateData.classification = data.classification;
  }

  return prisma.clientRequest.update({
    where: {
      tenantId_id: {
        tenantId,
        id: requestId,
      },
    },
    data: updateData,
  });
}

export async function applyClientRequestDisposition(
  prisma: PrismaClient,
  tenantId: string,
  requestId: string,
  data: ApplyClientRequestDispositionData,
): Promise<ClientRequest> {
  const updateData: Prisma.ClientRequestUncheckedUpdateInput = {
    disposition: data.disposition,
    duplicateOfId: data.duplicateOfId,
    changeOrderId: data.changeOrderId,
    decidedByUserId: data.decidedByUserId,
    decidedAt: data.decidedAt,
    updatedAt: toDbUnixSeconds(nowUnixSeconds()),
  };

  if (data.engagementId !== undefined) {
    updateData.engagementId = data.engagementId;
  }

  return prisma.clientRequest.update({
    where: {
      tenantId_id: {
        tenantId,
        id: requestId,
      },
    },
    data: updateData,
  });
}

export async function findEngagementForRequest(
  prisma: PrismaClient,
  tenantId: string,
  engagementId: string,
): Promise<EngagementRequestSummary | null> {
  return prisma.engagement.findFirst({
    where: {
      id: engagementId,
      tenantId,
    },
    select: {
      id: true,
      tenantId: true,
      billingCustomerId: true,
      status: true,
    },
  });
}

export async function findChangeOrderForRequest(
  prisma: PrismaClient,
  tenantId: string,
  changeOrderId: string,
): Promise<ChangeOrderRequestSummary | null> {
  return prisma.changeOrder.findFirst({
    where: {
      id: changeOrderId,
      tenantId,
    },
    select: {
      id: true,
      tenantId: true,
      engagementId: true,
      status: true,
    },
  });
}

/**
 * §5.3 engagement close gate: returns true if any `ClientRequest` linked to
 * `engagementId` within `tenantId` still has `disposition = 'pending'`.
 */
export async function hasPendingClientRequests(
  prisma: PrismaClient | Prisma.TransactionClient | HasPendingClientRequestsClient,
  tenantId: string,
  engagementId: string,
): Promise<boolean> {
  const client = prisma as HasPendingClientRequestsClient;
  const count = await client.clientRequest.count({
    where: {
      tenantId,
      engagementId,
      disposition: 'pending',
    },
  });
  return count > 0;
}
