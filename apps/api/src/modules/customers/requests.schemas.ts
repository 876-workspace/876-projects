import { z } from 'zod';

export const CLIENT_REQUEST_CLASSIFICATIONS = [
  'defect',
  'feature',
  'change',
  'content',
  'support',
  'inquiry',
  'clarification',
] as const;

export type ClientRequestClassification = (typeof CLIENT_REQUEST_CLASSIFICATIONS)[number];

export const CLIENT_REQUEST_DISPOSITIONS = [
  'pending',
  'in_scope',
  'warranty',
  'covered_by_agreement',
  'change_order',
  'new_engagement',
  'duplicate',
  'rejected',
  'deferred',
] as const;

export type ClientRequestDisposition = (typeof CLIENT_REQUEST_DISPOSITIONS)[number];

export const DECIDED_CLIENT_REQUEST_DISPOSITIONS = [
  'in_scope',
  'warranty',
  'covered_by_agreement',
  'change_order',
  'new_engagement',
  'duplicate',
  'rejected',
  'deferred',
] as const;

export type DecidedClientRequestDisposition = (typeof DECIDED_CLIENT_REQUEST_DISPOSITIONS)[number];

const nonEmptyTrimmedString = z.string().trim().min(1);
const nullableOptionalId = nonEmptyTrimmedString.nullable().optional();

/**
 * Direct client request entry (D06 / D16): allowed when no CRM request is
 * linked (`crmRequestId` is absent). Subject and body are required non-empty.
 * Disposition and decision metadata cannot be supplied at intake (D08).
 */
export const createClientRequestSchema = z.strictObject({
  billingCustomerId: nonEmptyTrimmedString,
  subject: nonEmptyTrimmedString,
  body: nonEmptyTrimmedString,
  requesterContactId: nullableOptionalId,
  engagementId: nullableOptionalId,
  projectId: nullableOptionalId,
  classification: z.enum(CLIENT_REQUEST_CLASSIFICATIONS).default('inquiry'),
});

export type CreateClientRequestInput = z.input<typeof createClientRequestSchema>;
export type ParsedCreateClientRequestInput = z.output<typeof createClientRequestSchema>;

/**
 * CRM request intake (D06 / D16): links to an existing CRM request without
 * copying CRM text (`subject` and `body` remain null). Idempotent on
 * `(tenantId, crmRequestId)`. Disposition cannot be supplied at intake (D08).
 */
export const intakeCrmRequestSchema = z.strictObject({
  crmRequestId: nonEmptyTrimmedString,
  billingCustomerId: nullableOptionalId,
  engagementId: nullableOptionalId,
  projectId: nullableOptionalId,
  classification: z.enum(CLIENT_REQUEST_CLASSIFICATIONS).default('inquiry'),
});

export type IntakeCrmRequestInput = z.input<typeof intakeCrmRequestSchema>;
export type ParsedIntakeCrmRequestInput = z.output<typeof intakeCrmRequestSchema>;

export const listClientRequestsQuerySchema = z.object({
  engagementId: nonEmptyTrimmedString.optional(),
  billingCustomerId: nonEmptyTrimmedString.optional(),
  disposition: z.enum(CLIENT_REQUEST_DISPOSITIONS).optional(),
  classification: z.enum(CLIENT_REQUEST_CLASSIFICATIONS).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export type ListClientRequestsQueryInput = z.input<typeof listClientRequestsQuerySchema>;
export type ParsedListClientRequestsQuery = z.output<typeof listClientRequestsQuerySchema>;

/**
 * Non-disposition updates and linking. Strict object prevents bypassing D08
 * by sending `disposition`, `decidedByUserId`, `decidedAt`, `duplicateOfId`,
 * `changeOrderId`, `crmRequestId`, or `aiAssessment`.
 */
export const updateClientRequestSchema = z.strictObject({
  subject: nonEmptyTrimmedString.optional(),
  body: nonEmptyTrimmedString.optional(),
  requesterContactId: nullableOptionalId,
  engagementId: nullableOptionalId,
  projectId: nullableOptionalId,
  classification: z.enum(CLIENT_REQUEST_CLASSIFICATIONS).optional(),
});

export type UpdateClientRequestInput = z.input<typeof updateClientRequestSchema>;
export type ParsedUpdateClientRequestInput = z.output<typeof updateClientRequestSchema>;

/**
 * Human-only disposition decision (D08). `decidedByUserId` is NEVER accepted
 * from request bodies; it is derived exclusively from the authenticated human
 * actor.
 */
export const decideClientRequestDispositionSchema = z
  .strictObject({
    disposition: z.enum(CLIENT_REQUEST_DISPOSITIONS),
    duplicateOfId: nullableOptionalId,
    changeOrderId: nullableOptionalId,
    engagementId: nullableOptionalId,
  })
  .superRefine((data, ctx) => {
    if (data.disposition === 'duplicate' && !data.duplicateOfId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['duplicateOfId'],
        message: 'duplicateOfId is required when disposition is duplicate.',
      });
    }

    if (
      data.disposition !== 'duplicate' &&
      data.duplicateOfId !== undefined &&
      data.duplicateOfId !== null
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['duplicateOfId'],
        message: 'duplicateOfId may only be set when disposition is duplicate.',
      });
    }

    if (
      data.disposition !== 'change_order' &&
      data.changeOrderId !== undefined &&
      data.changeOrderId !== null
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['changeOrderId'],
        message: 'changeOrderId may only be set when disposition is change_order.',
      });
    }
  });

export type DecideClientRequestDispositionInput = z.input<
  typeof decideClientRequestDispositionSchema
>;
export type ParsedDecideClientRequestDispositionInput = z.output<
  typeof decideClientRequestDispositionSchema
>;
