import type {
  Approval,
  Agreement,
  ChangeOrder,
  Deliverable,
  Engagement,
  HandoverChecklistItem,
  ScopeBaseline,
} from '../../db/generated/prisma/client.js';
import { getError, type ProjectsError } from './kernel/errors.js';
import {
  hashChangeOrderSubject,
  hashAgreementSubject,
  hashDeliverableSubject,
  hashHandoverSubject,
  hashScopeBaselineSubject,
} from './kernel/hash.js';
import { generateId } from './kernel/ids.js';
import type { ListPayload, ServiceResult } from './kernel/result.js';
import { toDbUnixSeconds } from './kernel/timestamps.js';
import type {
  ApprovalMethod,
  ApprovalSubjectType,
  ApprovalTerminalDecision,
  CreateApprovalInput,
  ListApprovalsQuery,
} from './approvals.schemas.js';

export const PRE_APPROVAL_CHANGE_ORDER_STATUSES = new Set<string>([
  'draft',
  'assessed',
  'internal_review',
  'sent',
]);

export interface ApprovalListWhereFilter {
  tenantId?: string;
  subjectType?: string;
  subjectId?: string | { in: string[] };
  decision?: string;
  kind?: string;
  requestedAt?: bigint | { lt: bigint };
  id?: string | { lt: string };
  OR?: ApprovalListWhereFilter[];
  AND?: ApprovalListWhereFilter[];
}

export interface ApprovalsTransactionPrisma {
  agreement: {
    findFirst(args: { where: { id: string; tenantId: string } }): Promise<Agreement | null>;
  };
  deliverable: {
    findFirst(args: { where: { id: string; tenantId: string } }): Promise<Deliverable | null>;
    updateMany(args: { where: { id: string; tenantId: string; status: string; engagementId: string; projectId: string; goalId: string | null; releaseId: string | null; name: string; description: string; targetAt: bigint | null; previewUrl: string | null }; data: { status: string; acceptanceApprovalId: string; updatedAt: bigint } }): Promise<{ count: number }>;
  };
  issue: {
    findMany(args: { where: { tenantId: string; releaseId: string; deletedAt: null }; select: { identifier: true } }): Promise<Array<{ identifier: string }>>;
  };
  approval: {
    findFirst(args: {
      where: {
        id: string;
        tenantId: string;
      };
    }): Promise<Approval | null>;
    create(args: {
      data: {
        id: string;
        tenantId: string;
        subjectType: string;
        subjectId: string;
        subjectHash: string;
        objectIdentity: string | null;
        kind: string;
        decision: string;
        exceptions: string | null;
        approverUserId: string | null;
        approverContactId: string | null;
        method: string | null;
        evidenceFileId: string | null;
        requestedByUserId: string;
        requestedAt: bigint;
        decidedAt: bigint | null;
      };
    }): Promise<Approval>;
    updateMany(args: {
      where: {
        id: string;
        tenantId: string;
        decision?: string;
      };
      data: {
        decision?: string;
        method?: string | null;
        exceptions?: string | null;
        evidenceFileId?: string | null;
        approverUserId?: string | null;
        approverContactId?: string | null;
        decidedAt?: bigint | null;
      };
    }): Promise<{ count: number }>;
  };
  scopeBaseline: {
    findFirst(args: {
      where: {
        id: string;
        tenantId: string;
      };
    }): Promise<ScopeBaseline | null>;
    updateMany(args: {
      where: {
        id: string;
        tenantId: string;
        approvalId?: null;
      };
      data: {
        approvalId: string | null;
      };
    }): Promise<{ count: number }>;
  };
  changeOrder: {
    findFirst(args: {
      where: {
        id: string;
        tenantId: string;
      };
    }): Promise<ChangeOrder | null>;
    updateMany(args: {
      where: {
        id: string;
        tenantId: string;
        status?: { in: string[] };
      };
      data: {
        status: string;
        updatedAt: bigint;
      };
    }): Promise<{ count: number }>;
  };
  changeOrderIssue: {
    findMany(args: {
      where: {
        tenantId: string;
        changeOrderId: string;
      };
    }): Promise<Array<{ issueId: string }>>;
  };
  engagement: {
    findFirst(args: {
      where: {
        id: string;
        tenantId: string;
      };
    }): Promise<Pick<Engagement, 'id' | 'tenantId'> | null>;
  };
  handoverChecklistItem: {
    findMany(args: {
      where: {
        tenantId: string;
        engagementId: string;
      };
    }): Promise<HandoverChecklistItem[]>;
  };
}

export interface ApprovalsRepositoryPrisma extends ApprovalsTransactionPrisma {
  approval: ApprovalsTransactionPrisma['approval'] & {
    findMany(args: {
      where: ApprovalListWhereFilter;
      orderBy?: Array<{ requestedAt?: 'asc' | 'desc'; id?: 'asc' | 'desc' }>;
      take?: number;
      skip?: number;
    }): Promise<Approval[]>;
    count(args: { where: ApprovalListWhereFilter }): Promise<number>;
  };
  scopeBaseline: ApprovalsTransactionPrisma['scopeBaseline'] & {
    findMany(args: {
      where: {
        tenantId: string;
        engagementId?: string;
        id?: { in: string[] };
      };
    }): Promise<Array<{ id: string; engagementId: string }>>;
  };
  changeOrder: ApprovalsTransactionPrisma['changeOrder'] & {
    findMany(args: {
      where: {
        tenantId: string;
        engagementId?: string;
        id?: { in: string[] };
      };
    }): Promise<Array<{ id: string; engagementId: string }>>;
  };
  $transaction<T>(
    fn: (tx: ApprovalsTransactionPrisma) => Promise<T>,
  ): Promise<T>;
}

export type LoadedApprovalSubject =
  | { ok: true; subjectType: 'agreement'; agreement: Agreement; engagementId: string | null; currentHash: string }
  | { ok: true; subjectType: 'deliverable'; deliverable: Deliverable; engagementId: string; currentHash: string }
  | {
      ok: true;
      subjectType: 'scope_baseline';
      baseline: ScopeBaseline;
      engagementId: string;
      currentHash: string;
    }
  | {
      ok: true;
      subjectType: 'change_order';
      changeOrder: ChangeOrder;
      engagementId: string;
      currentHash: string;
    }
  | {
      ok: true;
      subjectType: 'handover';
      engagementId: string;
      items: HandoverChecklistItem[];
      currentHash: string;
    }
  | {
      ok: false;
      error: ProjectsError;
    };

export interface ApprovalRecordWithContext {
  approval: Approval;
  engagementId: string | null;
}

class ApprovalTransactionRollbackError extends Error {
  readonly projectsError: ProjectsError;

  constructor(projectsError: ProjectsError) {
    super(projectsError.message);
    this.name = 'ApprovalTransactionRollbackError';
    this.projectsError = projectsError;
  }
}

export async function loadApprovalSubject(
  tx: ApprovalsTransactionPrisma,
  tenantId: string,
  subjectType: ApprovalSubjectType,
  subjectId: string,
): Promise<LoadedApprovalSubject> {
  if (subjectType === 'agreement') {
    const agreement = await tx.agreement.findFirst({ where: { id: subjectId, tenantId } });
    if (!agreement) return { ok: false, error: getError('projects/customers-approval-subject-not-found', { param: 'subjectId' }) };
    return { ok: true, subjectType, agreement, engagementId: agreement.engagementId, currentHash: hashAgreementSubject(agreement) };
  }
  if (subjectType === 'deliverable') {
    const deliverable = await tx.deliverable.findFirst({ where: { id: subjectId, tenantId } });
    if (!deliverable) return { ok: false, error: getError('projects/customers-approval-subject-not-found', { param: 'subjectId' }) };
    const issues = deliverable.releaseId ? await tx.issue.findMany({ where: { tenantId, releaseId: deliverable.releaseId, deletedAt: null }, select: { identifier: true } }) : [];
    return { ok: true, subjectType, deliverable, engagementId: deliverable.engagementId, currentHash: hashDeliverableSubject({ ...deliverable, releaseIssueIdentifiers: issues.map((issue) => issue.identifier) }) };
  }
  if (subjectType === 'scope_baseline') {
    const baseline = await tx.scopeBaseline.findFirst({
      where: { id: subjectId, tenantId },
    });
    if (!baseline) {
      return {
        ok: false,
        error: getError('projects/customers-approval-subject-not-found', {
          param: 'subjectId',
          description: 'Scope baseline not found for approval subject',
        }),
      };
    }

    const currentHash = hashScopeBaselineSubject({
      engagementId: baseline.engagementId,
      sequence: baseline.sequence,
      contentHash: baseline.contentHash,
    });

    return {
      ok: true,
      subjectType: 'scope_baseline',
      baseline,
      engagementId: baseline.engagementId,
      currentHash,
    };
  }

  if (subjectType === 'change_order') {
    const changeOrder = await tx.changeOrder.findFirst({
      where: { id: subjectId, tenantId },
    });
    if (!changeOrder) {
      return {
        ok: false,
        error: getError('projects/customers-approval-subject-not-found', {
          param: 'subjectId',
          description: 'Change order not found for approval subject',
        }),
      };
    }

    const issueLinks = await tx.changeOrderIssue.findMany({
      where: {
        tenantId,
        changeOrderId: changeOrder.id,
      },
    });

    const currentHash = hashChangeOrderSubject({
      engagementId: changeOrder.engagementId,
      fromBaselineId: changeOrder.fromBaselineId,
      title: changeOrder.title,
      impact: changeOrder.impact,
      quoteId: changeOrder.quoteId ?? null,
      issueIds: issueLinks.map((link) => link.issueId),
    });

    return {
      ok: true,
      subjectType: 'change_order',
      changeOrder,
      engagementId: changeOrder.engagementId,
      currentHash,
    };
  }

  if (subjectType === 'handover') {
    const engagement = await tx.engagement.findFirst({
      where: { id: subjectId, tenantId },
    });
    if (!engagement) {
      return {
        ok: false,
        error: getError('projects/customers-approval-subject-not-found', {
          param: 'subjectId',
          description: `Handover engagement '${subjectId}' not found`,
        }),
      };
    }

    const items = await tx.handoverChecklistItem.findMany({
      where: { tenantId, engagementId: engagement.id },
    });
    const currentHash = hashHandoverSubject({
      engagementId: engagement.id,
      items,
    });

    return {
      ok: true,
      subjectType: 'handover',
      engagementId: engagement.id,
      items,
      currentHash,
    };
  }

  return {
    ok: false,
    error: getError('projects/customers-approval-subject-not-found', {
      param: 'subjectType',
      description: `Approval subject type '${subjectType}' is not available before Phase 04 domain tables are introduced`,
    }),
  };
}

export async function createApprovalInTransaction(
  prisma: ApprovalsRepositoryPrisma,
  params: {
    tenantId: string;
    input: CreateApprovalInput;
    requestedByUserId: string;
    now: number;
    agreementFile?: { id: string; sha256: string; objectIdentity: string };
  },
): Promise<ServiceResult<ApprovalRecordWithContext>> {
  return prisma.$transaction(async (tx) => {
    const subjectResult = await loadApprovalSubject(
      tx,
      params.tenantId,
      params.input.subjectType,
      params.input.subjectId,
    );

    if (!subjectResult.ok) {
      return { data: null, error: subjectResult.error };
    }

    if (subjectResult.subjectType === 'agreement' && params.input.kind !== 'internal') {
      return { data: null, error: getError('projects/customers-approval-not-allowed', { description: 'This approval must be recorded internally.' }) };
    }

    if (subjectResult.subjectType === 'agreement' && (!params.agreementFile || subjectResult.agreement.status !== 'sent' || subjectResult.agreement.executedHash)) {
      return { data: null, error: getError('projects/customers-agreement-executed-file-required') };
    }
    const currentHash = subjectResult.subjectType === 'agreement' ? params.agreementFile!.sha256 : subjectResult.currentHash;
    if (
      params.input.subjectHash !== undefined &&
      params.input.subjectHash !== currentHash
    ) {
      return {
        data: null,
        error: getError('projects/customers-approval-hash-mismatch', {
          param: 'subjectHash',
          description:
            'Provided subjectHash does not match live approval subject state',
          details: {
            expectedHash: currentHash,
            providedHash: params.input.subjectHash,
          },
        }),
      };
    }

    const created = await tx.approval.create({
      data: {
        id: generateId('approval'),
        tenantId: params.tenantId,
        subjectType: params.input.subjectType,
        subjectId: params.input.subjectId,
        subjectHash: currentHash,
        objectIdentity: params.agreementFile?.objectIdentity ?? null,
        kind: params.input.kind,
        decision: 'pending',
        exceptions: null,
        approverUserId: null,
        approverContactId: params.input.approverContactId ?? null,
        method: null,
        evidenceFileId: params.agreementFile?.id ?? null,
        requestedByUserId: params.requestedByUserId,
        requestedAt: toDbUnixSeconds(params.now),
        decidedAt: null,
      },
    });

    return {
      data: {
        approval: created,
        engagementId: subjectResult.engagementId,
      },
      error: null,
    };
  });
}

export async function decideApprovalInTransaction(
  prisma: ApprovalsRepositoryPrisma,
  params: {
    tenantId: string;
    approvalId: string;
    decision: ApprovalTerminalDecision;
    method: ApprovalMethod;
    exceptions: string | null;
    evidenceFileId: string | null;
    /** Null for a client's own portal decision; internal decisions always carry a user. */
    approverUserId: string | null;
    approverContactId?: string | null;
    now: number;
    agreementFile?: { id: string; sha256: string; objectIdentity: string };
  },
): Promise<ServiceResult<ApprovalRecordWithContext>> {
  try {
    return await prisma.$transaction(async (tx) => {
      const existing = await tx.approval.findFirst({
        where: { id: params.approvalId, tenantId: params.tenantId },
      });

      if (!existing) {
        return {
          data: null,
          error: getError('projects/customers-approval-not-found', {
            param: 'approvalId',
          }),
        };
      }

      if (existing.decision !== 'pending') {
        return {
          data: null,
          error: getError('projects/customers-approval-already-decided', {
            param: 'approvalId',
            details: {
              existingDecision: existing.decision,
            },
          }),
        };
      }

      const subjectResult = await loadApprovalSubject(
        tx,
        params.tenantId,
        existing.subjectType as ApprovalSubjectType,
        existing.subjectId,
      );

      if (!subjectResult.ok) {
        return { data: null, error: subjectResult.error };
      }

      const currentHash = subjectResult.subjectType === 'agreement' && params.agreementFile?.id === existing.evidenceFileId ? params.agreementFile.sha256 : subjectResult.currentHash;
      if ((subjectResult.subjectType === 'agreement' && (!params.agreementFile || params.agreementFile.id !== existing.evidenceFileId || params.agreementFile.objectIdentity !== existing.objectIdentity || subjectResult.agreement.status !== 'sent' || subjectResult.agreement.executedHash)) || currentHash !== existing.subjectHash) {
        return {
          data: null,
          error: getError('projects/customers-approval-hash-mismatch', {
            param: 'approvalId',
            description:
              'Approval subject changed after approval request was created',
            details: {
              expectedHash: existing.subjectHash,
              currentHash,
              subjectType: existing.subjectType,
              subjectId: existing.subjectId,
            },
          }),
        };
      }

      // D08: a portal decision is the client's own act. It needs a client
      // approval bound to a contact and never carries an internal user.
      if (params.method === 'portal') {
        if (
          existing.kind !== 'client' ||
          !params.approverContactId ||
          params.approverUserId !== null ||
          (existing.approverContactId !== null &&
            existing.approverContactId !== params.approverContactId)
        ) {
          return {
            data: null,
            error: getError('projects/customers-approval-not-allowed', {
              description: 'Only the client contact can decide a portal approval.',
            }),
          };
        }
      } else if (params.approverUserId === null) {
        return { data: null, error: getError('projects/customers-approval-not-allowed') };
      }

      if (subjectResult.subjectType === 'deliverable') {
        const internalAcceptance = existing.kind === 'internal' && params.method === 'upload' && !!params.evidenceFileId;
        const clientAcceptance = existing.kind === 'client' && params.method === 'portal' && params.decision !== 'conditional';
        if (subjectResult.deliverable.status !== 'ready_for_review' || !(internalAcceptance || clientAcceptance)) {
          return { data: null, error: getError('projects/customers-deliverable-approval-required', { description: 'Deliverable decisions require an internal upload approval with evidence, or the client portal decision, while ready for review.' }) };
        }
      }
      if (subjectResult.subjectType === 'agreement' && existing.kind !== 'internal') {
        return { data: null, error: getError('projects/customers-approval-not-allowed') };
      }

      if (
        subjectResult.subjectType === 'scope_baseline' &&
        subjectResult.baseline.approvalId !== null
      ) {
        return {
          data: null,
          error: getError('projects/customers-baseline-immutable', {
            param: 'subjectId',
            description: 'Scope baseline already has an approval recorded',
          }),
        };
      }


      if (
        subjectResult.subjectType === 'change_order' &&
        !PRE_APPROVAL_CHANGE_ORDER_STATUSES.has(
          subjectResult.changeOrder.status,
        )
      ) {
        return {
          data: null,
          error: getError('projects/customers-change-order-invalid-transition', {
            param: 'subjectId',
            description: `Change order in status '${subjectResult.changeOrder.status}' cannot transition on approval decision`,
          }),
        };
      }

      const nowDb = toDbUnixSeconds(params.now);

      const approvalUpdate = await tx.approval.updateMany({
        where: {
          id: existing.id,
          tenantId: params.tenantId,
          decision: 'pending',
        },
        data: {
          decision: params.decision,
          method: params.method,
          exceptions:
            params.decision === 'conditional' ? params.exceptions : null,
          evidenceFileId: subjectResult.subjectType === 'agreement' ? existing.evidenceFileId : params.evidenceFileId,
          approverUserId: params.approverUserId,
          approverContactId:
            params.approverContactId !== undefined
              ? params.approverContactId
              : existing.approverContactId,
          decidedAt: nowDb,
        },
      });

      if (approvalUpdate.count !== 1) {
        throw new ApprovalTransactionRollbackError(
          getError('projects/customers-approval-already-decided', {
            param: 'approvalId',
          }),
        );
      }

      if (subjectResult.subjectType === 'deliverable' && (params.decision === 'approved' || params.decision === 'rejected')) {
        const { id, engagementId, projectId, goalId, releaseId, name, description, targetAt, previewUrl } = subjectResult.deliverable;
        const changed = await tx.deliverable.updateMany({ where: { id, tenantId: params.tenantId, status: 'ready_for_review', engagementId, projectId, goalId, releaseId, name, description, targetAt, previewUrl }, data: { status: params.decision === 'approved' ? 'accepted' : 'rejected', acceptanceApprovalId: existing.id, updatedAt: nowDb } });
        if (changed.count !== 1) throw new ApprovalTransactionRollbackError(getError('projects/customers-deliverable-invalid-transition'));
      }

      if (
        subjectResult.subjectType === 'scope_baseline' &&
        (params.decision === 'approved' || params.decision === 'conditional')
      ) {
        const baselineUpdate = await tx.scopeBaseline.updateMany({
          where: {
            id: subjectResult.baseline.id,
            tenantId: params.tenantId,
            approvalId: null,
          },
          data: {
            approvalId: existing.id,
          },
        });

        if (baselineUpdate.count !== 1) {
          throw new ApprovalTransactionRollbackError(
            getError('projects/customers-baseline-immutable', {
              param: 'subjectId',
              description: 'Scope baseline already has an approval recorded',
            }),
          );
        }
      }

      if (
        subjectResult.subjectType === 'change_order' &&
        (params.decision === 'approved' ||
          params.decision === 'conditional' ||
          params.decision === 'rejected')
      ) {
        const nextStatus =
          params.decision === 'rejected' ? 'declined' : 'approved';
        const changeOrderUpdate = await tx.changeOrder.updateMany({
          where: {
            id: subjectResult.changeOrder.id,
            tenantId: params.tenantId,
            status: { in: Array.from(PRE_APPROVAL_CHANGE_ORDER_STATUSES) },
          },
          data: {
            status: nextStatus,
            updatedAt: nowDb,
          },
        });

        if (changeOrderUpdate.count !== 1) {
          throw new ApprovalTransactionRollbackError(
            getError('projects/customers-change-order-invalid-transition', {
              param: 'subjectId',
              description: `Change order in status '${subjectResult.changeOrder.status}' cannot transition to '${nextStatus}'`,
            }),
          );
        }
      }

      const updated = await tx.approval.findFirst({
        where: { id: existing.id, tenantId: params.tenantId },
      });

      if (!updated) {
        throw new ApprovalTransactionRollbackError(
          getError('projects/customers-approval-not-found', {
            param: 'approvalId',
          }),
        );
      }

      return {
        data: {
          approval: updated,
          engagementId: subjectResult.engagementId,
        },
        error: null,
      };
    });
  } catch (err) {
    if (err instanceof ApprovalTransactionRollbackError) {
      return { data: null, error: err.projectsError };
    }
    throw err;
  }
}

export async function findApprovalById(
  prisma: ApprovalsRepositoryPrisma,
  tenantId: string,
  approvalId: string,
): Promise<ApprovalRecordWithContext | null> {
  const approval = await prisma.approval.findFirst({
    where: { id: approvalId, tenantId },
  });
  if (!approval) {
    return null;
  }

  const engagementMap = await resolveEngagementIdsForApprovals(
    prisma,
    tenantId,
    [approval],
  );
  return {
    approval,
    engagementId:
      engagementMap.get(`${approval.subjectType}:${approval.subjectId}`) ?? null,
  };
}

export async function resolveEngagementIdsForApprovals(
  prisma: ApprovalsRepositoryPrisma,
  tenantId: string,
  rows: Approval[],
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  if (rows.length === 0) {
    return result;
  }

  const baselineIds = Array.from(
    new Set(
      rows
        .filter((row) => row.subjectType === 'scope_baseline')
        .map((row) => row.subjectId),
    ),
  );
  const changeOrderIds = Array.from(
    new Set(
      rows
        .filter((row) => row.subjectType === 'change_order')
        .map((row) => row.subjectId),
    ),
  );

  if (baselineIds.length > 0) {
    const baselines = await prisma.scopeBaseline.findMany({
      where: { tenantId, id: { in: baselineIds } },
    });
    for (const baseline of baselines) {
      result.set(`scope_baseline:${baseline.id}`, baseline.engagementId);
    }
  }

  if (changeOrderIds.length > 0) {
    const changeOrders = await prisma.changeOrder.findMany({
      where: { tenantId, id: { in: changeOrderIds } },
    });
    for (const changeOrder of changeOrders) {
      result.set(`change_order:${changeOrder.id}`, changeOrder.engagementId);
    }
  }

  for (const row of rows) {
    if (row.subjectType === 'handover') {
      result.set(`handover:${row.subjectId}`, row.subjectId);
    }
  }

  return result;
}

export async function listApprovals(
  prisma: ApprovalsRepositoryPrisma,
  tenantId: string,
  query: ListApprovalsQuery,
  generatedAt: number,
): Promise<ServiceResult<ListPayload<ApprovalRecordWithContext>>> {
  const limit = query.limit ?? 50;
  const offset = query.offset ?? 0;

  const baseFilter: ApprovalListWhereFilter = {
    tenantId,
  };

  if (query.decision !== undefined) {
    baseFilter.decision = query.decision;
  }
  if (query.kind !== undefined) {
    baseFilter.kind = query.kind;
  }
  if (query.subjectType !== undefined) {
    baseFilter.subjectType = query.subjectType;
  }
  if (query.subjectId !== undefined) {
    baseFilter.subjectId = query.subjectId;
  }

  if (query.engagementId !== undefined) {
    if (
      query.subjectType === 'deliverable' ||
      query.subjectType === 'agreement'
    ) {
      return {
        data: {
          generatedAt,
          items: [],
          hasMore: false,
          totalCount: 0,
        },
        error: null,
      };
    }

    const needBaselines =
      query.subjectType === undefined || query.subjectType === 'scope_baseline';
    const needChangeOrders =
      query.subjectType === undefined || query.subjectType === 'change_order';
    const needHandover =
      query.subjectType === undefined || query.subjectType === 'handover';

    const baselineIds = needBaselines
      ? (
          await prisma.scopeBaseline.findMany({
            where: { tenantId, engagementId: query.engagementId },
          })
        ).map((row) => row.id)
      : [];

    const changeOrderIds = needChangeOrders
      ? (
          await prisma.changeOrder.findMany({
            where: { tenantId, engagementId: query.engagementId },
          })
        ).map((row) => row.id)
      : [];

    const filteredBaselineIds =
      query.subjectId !== undefined
        ? baselineIds.filter((id) => id === query.subjectId)
        : baselineIds;
    const filteredChangeOrderIds =
      query.subjectId !== undefined
        ? changeOrderIds.filter((id) => id === query.subjectId)
        : changeOrderIds;

    const orClauses: ApprovalListWhereFilter[] = [];
    if (filteredBaselineIds.length > 0) {
      orClauses.push({
        subjectType: 'scope_baseline',
        subjectId: { in: filteredBaselineIds },
      });
    }
    if (filteredChangeOrderIds.length > 0) {
      orClauses.push({
        subjectType: 'change_order',
        subjectId: { in: filteredChangeOrderIds },
      });
    }
    if (
      needHandover &&
      (query.subjectId === undefined || query.subjectId === query.engagementId)
    ) {
      orClauses.push({
        subjectType: 'handover',
        subjectId: { in: [query.engagementId] },
      });
    }

    if (orClauses.length === 0) {
      return {
        data: {
          generatedAt,
          items: [],
          hasMore: false,
          totalCount: 0,
        },
        error: null,
      };
    }

    baseFilter.OR = orClauses;
  }

  let where: ApprovalListWhereFilter = baseFilter;

  if (query.startingAfter !== undefined) {
    const cursorRow = await prisma.approval.findFirst({
      where: { id: query.startingAfter, tenantId },
    });
    if (!cursorRow) {
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'startingAfter',
          description: 'startingAfter cursor was not found',
        }),
      };
    }

    where = {
      AND: [
        baseFilter,
        {
          OR: [
            { requestedAt: { lt: cursorRow.requestedAt } },
            {
              requestedAt: cursorRow.requestedAt,
              id: { lt: cursorRow.id },
            },
          ],
        },
      ],
    };
  }

  const [totalCount, fetchedRows] = await Promise.all([
    prisma.approval.count({ where: baseFilter }),
    prisma.approval.findMany({
      where,
      orderBy: [{ requestedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      skip: query.startingAfter !== undefined ? 0 : offset,
    }),
  ]);

  const hasMore = fetchedRows.length > limit;
  const rows = hasMore ? fetchedRows.slice(0, limit) : fetchedRows;

  const engagementMap = await resolveEngagementIdsForApprovals(
    prisma,
    tenantId,
    rows,
  );

  return {
    data: {
      generatedAt,
      items: rows.map((row) => ({
        approval: row,
        engagementId:
          engagementMap.get(`${row.subjectType}:${row.subjectId}`) ?? null,
      })),
      hasMore,
      totalCount,
    },
    error: null,
  };
}
