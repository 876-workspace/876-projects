import { z } from 'zod';

export const APPROVAL_SUBJECT_TYPES = [
  'scope_baseline',
  'change_order',
  'deliverable',
  'handover',
  'agreement',
] as const;

export const PHASE03_APPROVAL_SUBJECT_TYPES = [
  'scope_baseline',
  'change_order',
] as const;

export const APPROVAL_KINDS = ['internal', 'client'] as const;

export const APPROVAL_DECISIONS = [
  'pending',
  'approved',
  'rejected',
  'conditional',
] as const;

export const APPROVAL_TERMINAL_DECISIONS = [
  'approved',
  'rejected',
  'conditional',
] as const;

export const APPROVAL_METHODS = [
  'portal',
  'email',
  'upload',
  'in_person',
] as const;

export type ApprovalSubjectType = (typeof APPROVAL_SUBJECT_TYPES)[number];
export type Phase03ApprovalSubjectType =
  (typeof PHASE03_APPROVAL_SUBJECT_TYPES)[number];
export type ApprovalKind = (typeof APPROVAL_KINDS)[number];
export type ApprovalDecision = (typeof APPROVAL_DECISIONS)[number];
export type ApprovalTerminalDecision =
  (typeof APPROVAL_TERMINAL_DECISIONS)[number];
export type ApprovalMethod = (typeof APPROVAL_METHODS)[number];

export const approvalSubjectTypeSchema = z.enum(APPROVAL_SUBJECT_TYPES);
export const approvalKindSchema = z.enum(APPROVAL_KINDS);
export const approvalDecisionSchema = z.enum(APPROVAL_DECISIONS);
export const approvalTerminalDecisionSchema = z.enum(
  APPROVAL_TERMINAL_DECISIONS,
);
export const approvalMethodSchema = z.enum(APPROVAL_METHODS);

export const createApprovalSchema = z.object({
  subjectType: approvalSubjectTypeSchema,
  subjectId: z.string().trim().min(1),
  kind: approvalKindSchema,
  approverContactId: z.string().trim().min(1).nullable().optional(),
  subjectHash: z.string().trim().min(1).optional(),
  sessionId: z.string().trim().min(1).optional(),
  requestedByUserId: z.string().trim().min(1).optional(),
});

export type CreateApprovalInput = z.infer<typeof createApprovalSchema>;

export const decideApprovalSchema = z
  .object({
    decision: approvalTerminalDecisionSchema,
    method: approvalMethodSchema,
    exceptions: z.string().trim().min(1).nullable().optional(),
    evidenceFileId: z.string().trim().min(1).nullable().optional(),
    approverContactId: z.string().trim().min(1).nullable().optional(),
    approverUserId: z.string().trim().min(1).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.decision === 'conditional') {
      if (!data.exceptions) {
        ctx.addIssue({
          code: 'custom',
          path: ['exceptions'],
          message:
            'exceptions must be a non-empty string when decision is conditional',
        });
      }
      return;
    }

    if (data.exceptions !== undefined && data.exceptions !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['exceptions'],
        message: 'exceptions may only be provided when decision is conditional',
      });
    }
  });

export type DecideApprovalInput = z.infer<typeof decideApprovalSchema>;

export const listApprovalsQuerySchema = z.object({
  subjectType: approvalSubjectTypeSchema.optional(),
  subjectId: z.string().trim().min(1).optional(),
  decision: approvalDecisionSchema.optional(),
  kind: approvalKindSchema.optional(),
  engagementId: z.string().trim().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).optional(),
  startingAfter: z.string().trim().min(1).optional(),
});

export type ListApprovalsQuery = z.infer<typeof listApprovalsQuerySchema>;
