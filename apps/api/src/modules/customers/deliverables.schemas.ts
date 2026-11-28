import { z } from 'zod';

import { APPROVAL_KINDS } from './approvals.schemas.js';

export const DELIVERABLE_STATUSES = [
  'planned',
  'in_progress',
  'ready_for_review',
  'accepted',
  'rejected',
] as const;

export type DeliverableStatus = (typeof DELIVERABLE_STATUSES)[number];

export const DELIVERABLE_TRANSITIONS: Readonly<
  Record<DeliverableStatus, readonly DeliverableStatus[]>
> = {
  planned: ['in_progress', 'ready_for_review'],
  in_progress: ['planned', 'ready_for_review'],
  ready_for_review: ['in_progress', 'rejected'],
  rejected: ['in_progress', 'ready_for_review'],
  accepted: [],
};

export function isDeliverableStatus(value: string): value is DeliverableStatus {
  return (DELIVERABLE_STATUSES as readonly string[]).includes(value);
}

export function canTransitionDeliverable(
  from: DeliverableStatus,
  to: DeliverableStatus,
): boolean {
  return DELIVERABLE_TRANSITIONS[from].includes(to);
}

const nonEmptyIdSchema = z.string().trim().min(1).max(191);
const nullableIdSchema = nonEmptyIdSchema.nullable();
const nullableUnixTimestampSchema = z
  .number()
  .int()
  .nonnegative()
  .nullable();
const nullablePreviewUrlSchema = z
  .string()
  .trim()
  .url()
  .max(2048)
  .nullable();

export const deliverableStatusSchema = z.enum(DELIVERABLE_STATUSES);

export const createDeliverableSchema = z.strictObject({
  engagementId: nonEmptyIdSchema,
  projectId: nonEmptyIdSchema,
  goalId: nullableIdSchema.optional(),
  releaseId: nullableIdSchema.optional(),
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(20000).optional(),
  targetAt: nullableUnixTimestampSchema.optional(),
  previewUrl: nullablePreviewUrlSchema.optional(),
});

export type CreateDeliverableInput = z.infer<typeof createDeliverableSchema>;

export const createEngagementDeliverableSchema = z.strictObject({
  engagementId: nonEmptyIdSchema.optional(),
  projectId: nonEmptyIdSchema,
  goalId: nullableIdSchema.optional(),
  releaseId: nullableIdSchema.optional(),
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(20000).optional(),
  targetAt: nullableUnixTimestampSchema.optional(),
  previewUrl: nullablePreviewUrlSchema.optional(),
});

export type CreateEngagementDeliverableInput = z.infer<
  typeof createEngagementDeliverableSchema
>;

export const updateDeliverableSchema = z.strictObject({
  projectId: nonEmptyIdSchema.optional(),
  goalId: nullableIdSchema.optional(),
  releaseId: nullableIdSchema.optional(),
  name: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(20000).optional(),
  targetAt: nullableUnixTimestampSchema.optional(),
  previewUrl: nullablePreviewUrlSchema.optional(),
});

export type UpdateDeliverableInput = z.infer<typeof updateDeliverableSchema>;

export const transitionDeliverableSchema = z.strictObject({
  status: deliverableStatusSchema,
});

export type TransitionDeliverableInput = z.infer<
  typeof transitionDeliverableSchema
>;

export const requestDeliverableAcceptanceSchema = z.strictObject({
  kind: z.enum(APPROVAL_KINDS).optional(),
  approverContactId: nullableIdSchema.optional(),
  requestedByUserId: nonEmptyIdSchema.optional(),
});

export type RequestDeliverableAcceptanceInput = z.infer<
  typeof requestDeliverableAcceptanceSchema
>;

export const listDeliverablesQuerySchema = z.strictObject({
  engagementId: nonEmptyIdSchema.optional(),
  projectId: nonEmptyIdSchema.optional(),
  goalId: nonEmptyIdSchema.optional(),
  releaseId: nonEmptyIdSchema.optional(),
  status: deliverableStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

export type ListDeliverablesQuery = z.infer<typeof listDeliverablesQuerySchema>;
