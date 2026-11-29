import type { Approval } from '../../db/generated/prisma/client.js';
import {
  fromDbUnixSeconds,
  nullableFromDbUnixSeconds,
} from './kernel/timestamps.js';
import type {
  ApprovalDecision,
  ApprovalKind,
  ApprovalMethod,
  ApprovalSubjectType,
} from './approvals.schemas.js';

export interface ApprovalDto {
  id: string;
  object: 'projects.approval';
  tenantId: string;
  subjectType: ApprovalSubjectType;
  subjectId: string;
  subjectHash: string;
  engagementId: string | null;
  kind: ApprovalKind;
  decision: ApprovalDecision;
  exceptions: string | null;
  approverUserId: string | null;
  approverContactId: string | null;
  method: ApprovalMethod | null;
  evidenceFileId: string | null;
  requestedByUserId: string;
  requestedAt: number;
  decidedAt: number | null;
}

export function serializeApproval(
  row: Approval,
  context?: { engagementId?: string | null },
): ApprovalDto {
  return {
    id: row.id,
    object: 'projects.approval',
    tenantId: row.tenantId,
    subjectType: row.subjectType as ApprovalSubjectType,
    subjectId: row.subjectId,
    subjectHash: row.subjectHash,
    engagementId: context?.engagementId ?? null,
    kind: row.kind as ApprovalKind,
    decision: row.decision as ApprovalDecision,
    exceptions: row.exceptions ?? null,
    approverUserId: row.approverUserId ?? null,
    approverContactId: row.approverContactId ?? null,
    method: (row.method as ApprovalMethod | null | undefined) ?? null,
    evidenceFileId: row.evidenceFileId ?? null,
    requestedByUserId: row.requestedByUserId,
    requestedAt: fromDbUnixSeconds(row.requestedAt),
    decidedAt: nullableFromDbUnixSeconds(row.decidedAt),
  };
}
