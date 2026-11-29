import { getPrisma } from './customers-db.repository.js';
import { getError } from './kernel/errors.js';
import type { ListPayload, ServiceResult } from './kernel/result.js';
import { nowUnixSeconds } from './kernel/timestamps.js';
import {
  type ApprovalsRepositoryPrisma,
  createApprovalInTransaction,
  decideApprovalInTransaction,
  findApprovalById,
  listApprovals as listApprovalsFromRepo,
} from './approvals.repository.js';
import {
  type CreateApprovalInput,
  createApprovalSchema,
  type DecideApprovalInput,
  decideApprovalSchema,
  type ListApprovalsQuery,
  listApprovalsQuerySchema,
} from './approvals.schemas.js';
import {
  type ApprovalDto,
  serializeApproval,
} from './approvals.serializers.js';
import { type HostReadsPrisma, resolveTenant } from './host-reads.js';
import { buildCustomerAppFileCaller, completeCustomerUploadSession, CUSTOMER_UPLOAD_ROUTES, listCustomerResourceLinks, PROJECTS_CUSTOMERS_SOURCE_APP_ID, retrieveCustomerStorageFile, type CustomersStorageProvider } from './storage.js';
import { readAgreementFile } from './agreement-file.js';

export interface ApprovalActor {
  userId?: string | null;
  isAgent?: boolean;
  role?: string | null;
}

export interface ApprovalsServiceDeps {
  prisma?: ApprovalsRepositoryPrisma & HostReadsPrisma;
  now?: () => number;
  storage?: CustomersStorageProvider;
}

export interface ApprovalsService {
  createApproval(
    organizationId: string,
    input: CreateApprovalInput,
    actor?: ApprovalActor,
  ): Promise<ServiceResult<ApprovalDto>>;
  listApprovals(
    organizationId: string,
    query?: ListApprovalsQuery,
  ): Promise<ServiceResult<ListPayload<ApprovalDto>>>;
  getApproval(
    organizationId: string,
    approvalId: string,
  ): Promise<ServiceResult<ApprovalDto>>;
  decideApproval(
    organizationId: string,
    approvalId: string,
    input: DecideApprovalInput,
    actor?: ApprovalActor,
  ): Promise<ServiceResult<ApprovalDto>>;
}

const DISALLOWED_DECIDER_ROLES = new Set<string>([
  'worker',
  'operator-read',
  'portal',
  'contact',
  'external',
]);

export function createApprovalsService(
  deps: ApprovalsServiceDeps = {},
): ApprovalsService {
  const db = (): ApprovalsRepositoryPrisma & HostReadsPrisma =>
    deps.prisma ?? getPrisma();
  const now: () => number = deps.now ?? nowUnixSeconds;

  return {
    async createApproval(organizationId, input, actor) {
      const prisma = db();
      const tenant = await resolveTenant(organizationId, prisma);
      if (!tenant) {
        return {
          data: null,
          error: getError('projects/tenant-not-found', {
            param: 'organizationId',
          }),
        };
      }

      const parsed = createApprovalSchema.safeParse(input);
      if (!parsed.success) {
        const firstIssue = parsed.error.issues[0];
        const firstPath = firstIssue?.path[0];
        return {
          data: null,
          error: getError('projects/invalid-request', {
            param: firstPath !== undefined ? String(firstPath) : undefined,
            description:
              firstIssue?.message ?? 'Invalid approval creation payload',
          }),
        };
      }

      if (actor?.role === 'operator-read') {
        return {
          data: null,
          error: getError('projects/customers-approval-not-allowed', {
            description: 'Read-only actors cannot create approval requests',
          }),
        };
      }

      const actorUserId = actor?.userId?.trim() || null;
      const bodyRequestedBy = parsed.data.requestedByUserId ?? null;

      if (actorUserId && bodyRequestedBy && actorUserId !== bodyRequestedBy) {
        return {
          data: null,
          error: getError('projects/customers-approval-not-allowed', {
            param: 'requestedByUserId',
            description:
              'requestedByUserId must match the authenticated actor userId',
          }),
        };
      }

      const requestedByUserId = actorUserId ?? bodyRequestedBy;
      if (!requestedByUserId) {
        return {
          data: null,
          error: getError('projects/customers-approval-not-allowed', {
            param: 'requestedByUserId',
            description:
              'Authenticated actor userId is required to request an approval',
          }),
        };
      }

      let agreementFile: { id: string; sha256: string; objectIdentity: string } | undefined;
      if (parsed.data.subjectType === 'agreement') {
        if (!parsed.data.sessionId || parsed.data.subjectHash !== undefined) return { data: null, error: getError('projects/invalid-request') };
        const storage = deps.storage?.();
        const completed = await completeCustomerUploadSession(storage, parsed.data.sessionId);
        if (completed.error) return completed;
        const file = await readAgreementFile(storage, organizationId, requestedByUserId, completed.data.id);
        if (file.error) return file;
        agreementFile = file.data;
      } else if (parsed.data.sessionId) return { data: null, error: getError('projects/invalid-request') };

      const created = await createApprovalInTransaction(prisma, {
        tenantId: tenant.id,
        input: parsed.data,
        requestedByUserId,
        now: now(),
        agreementFile,
      });

      if (created.error) {
        return { data: null, error: created.error };
      }

      return {
        data: serializeApproval(created.data.approval, {
          engagementId: created.data.engagementId,
        }),
        error: null,
      };
    },

    async listApprovals(organizationId, query = {}) {
      const prisma = db();
      const tenant = await resolveTenant(organizationId, prisma);
      if (!tenant) {
        return {
          data: null,
          error: getError('projects/tenant-not-found', {
            param: 'organizationId',
          }),
        };
      }

      const parsed = listApprovalsQuerySchema.safeParse(query);
      if (!parsed.success) {
        const firstIssue = parsed.error.issues[0];
        const firstPath = firstIssue?.path[0];
        return {
          data: null,
          error: getError('projects/invalid-request', {
            param: firstPath !== undefined ? String(firstPath) : undefined,
            description:
              firstIssue?.message ?? 'Invalid approvals list query parameters',
          }),
        };
      }

      const listed = await listApprovalsFromRepo(
        prisma,
        tenant.id,
        parsed.data,
        now(),
      );

      if (listed.error) {
        return { data: null, error: listed.error };
      }

      return {
        data: {
          generatedAt: listed.data.generatedAt,
          items: listed.data.items.map((item) =>
            serializeApproval(item.approval, {
              engagementId: item.engagementId,
            }),
          ),
          hasMore: listed.data.hasMore,
          totalCount: listed.data.totalCount,
        },
        error: null,
      };
    },

    async getApproval(organizationId, approvalId) {
      const prisma = db();
      const tenant = await resolveTenant(organizationId, prisma);
      if (!tenant) {
        return {
          data: null,
          error: getError('projects/tenant-not-found', {
            param: 'organizationId',
          }),
        };
      }

      const trimmedId = approvalId.trim();
      if (!trimmedId) {
        return {
          data: null,
          error: getError('projects/invalid-request', {
            param: 'approvalId',
            description: 'approvalId is required',
          }),
        };
      }

      const record = await findApprovalById(prisma, tenant.id, trimmedId);
      if (!record) {
        return {
          data: null,
          error: getError('projects/customers-approval-not-found', {
            param: 'approvalId',
          }),
        };
      }

      return {
        data: serializeApproval(record.approval, {
          engagementId: record.engagementId,
        }),
        error: null,
      };
    },

    async decideApproval(organizationId, approvalId, input, actor) {
      const prisma = db();
      const tenant = await resolveTenant(organizationId, prisma);
      if (!tenant) {
        return {
          data: null,
          error: getError('projects/tenant-not-found', {
            param: 'organizationId',
          }),
        };
      }

      const trimmedId = approvalId.trim();
      if (!trimmedId) {
        return {
          data: null,
          error: getError('projects/invalid-request', {
            param: 'approvalId',
            description: 'approvalId is required',
          }),
        };
      }

      const parsed = decideApprovalSchema.safeParse(input);
      if (!parsed.success) {
        const firstIssue = parsed.error.issues[0];
        const firstPath = firstIssue?.path[0];
        return {
          data: null,
          error: getError('projects/invalid-request', {
            param: firstPath !== undefined ? String(firstPath) : undefined,
            description:
              firstIssue?.message ?? 'Invalid approval decision payload',
          }),
        };
      }

      if (
        actor?.isAgent === true ||
        (actor?.role !== undefined &&
          actor.role !== null &&
          DISALLOWED_DECIDER_ROLES.has(actor.role))
      ) {
        return {
          data: null,
          error: getError('projects/customers-approval-not-allowed', {
            description:
              'Automated agents and non-internal actors cannot decide approvals',
          }),
        };
      }

      if (parsed.data.method === 'portal') {
        return {
          data: null,
          error: getError('projects/customers-approval-not-allowed', {
            param: 'method',
            description:
              'A portal approval is the client contact\'s own decision and cannot be recorded by an internal caller',
          }),
        };
      }

      const actorUserId = actor?.userId?.trim() || null;
      const bodyApproverUserId = parsed.data.approverUserId ?? null;

      if (
        actorUserId &&
        bodyApproverUserId &&
        actorUserId !== bodyApproverUserId
      ) {
        return {
          data: null,
          error: getError('projects/customers-approval-not-allowed', {
            param: 'approverUserId',
            description:
              'approverUserId must match the authenticated internal actor',
          }),
        };
      }

      const approverUserId = actorUserId ?? bodyApproverUserId;
      if (!approverUserId) {
        return {
          data: null,
          error: getError('projects/customers-approval-not-allowed', {
            param: 'approverUserId',
            description:
              'Authenticated internal approverUserId is required to decide an approval',
          }),
        };
      }

      const storage = deps.storage?.();
      const existing = await findApprovalById(prisma, tenant.id, trimmedId);
      let agreementFile: { id: string; sha256: string; objectIdentity: string } | undefined;
      if (existing?.approval.subjectType === 'agreement') {
        if (!existing.approval.evidenceFileId) return { data: null, error: getError('projects/customers-agreement-executed-file-required') };
        const file = await readAgreementFile(storage, organizationId, approverUserId, existing.approval.evidenceFileId);
        if (file.error) return file;
        agreementFile = file.data;
      }
      if (existing?.approval.subjectType === 'deliverable' && existing.approval.kind === 'internal') {
        if (parsed.data.method !== 'upload' || !parsed.data.evidenceFileId) {
          return { data: null, error: getError('projects/customers-deliverable-approval-required') };
        }
        const caller = buildCustomerAppFileCaller(approverUserId);
        if (caller.error) return caller;
        const file = await retrieveCustomerStorageFile(storage, { fileId: parsed.data.evidenceFileId, caller: caller.data, audience: 'client', routeKey: CUSTOMER_UPLOAD_ROUTES.evidence });
        if (file.error) return file;
        if (file.data.id !== parsed.data.evidenceFileId || file.data.owner_type !== 'organization' || file.data.owner_id !== organizationId || file.data.status !== 'ready' || file.data.purpose !== 'projects_customer_evidence' || file.data.audience !== 'app') {
          return { data: null, error: getError('projects/customers-deliverable-approval-required') };
        }
        if (!storage) return { data: null, error: getError('projects/customers-storage-unavailable') }
        const identity = await storage.files.verifyAgreement(file.data.id, caller.data)
        if (identity.error) return { data: null, error: getError(identity.error.code === 'storage/object-changed' ? 'projects/customers-approval-hash-mismatch' : 'projects/customers-storage-unavailable') }
        if (identity.data.sha256 !== identity.data.recorded_sha256 || identity.data.object_identity !== identity.data.recorded_object_identity) return { data: null, error: getError('projects/customers-approval-hash-mismatch') }
        const links = await listCustomerResourceLinks(storage, { app_id: PROJECTS_CUSTOMERS_SOURCE_APP_ID, resource_type: 'deliverable', resource_id: existing.approval.subjectId, relation: 'acceptance-evidence' }, caller.data)
        if (links.error) return links
        if (!links.data.some(link => link.file_id === file.data.id)) return { data: null, error: getError('projects/customers-deliverable-approval-required') }
      }

      const decided = await decideApprovalInTransaction(prisma, {
        tenantId: tenant.id,
        approvalId: trimmedId,
        decision: parsed.data.decision,
        method: parsed.data.method,
        exceptions: parsed.data.exceptions ?? null,
        evidenceFileId: parsed.data.evidenceFileId ?? null,
        approverUserId,
        approverContactId: parsed.data.approverContactId,
        now: now(),
        agreementFile,
      });

      if (decided.error) {
        return { data: null, error: decided.error };
      }

      return {
        data: serializeApproval(decided.data.approval, {
          engagementId: decided.data.engagementId,
        }),
        error: null,
      };
    },
  };
}
