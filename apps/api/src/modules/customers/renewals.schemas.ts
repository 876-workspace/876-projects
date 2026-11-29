import { z } from 'zod'

export const RENEWAL_REMINDER_KINDS = [
  'agreement_expiry',
  'warranty_expiry',
] as const

export type RenewalReminderKind = (typeof RENEWAL_REMINDER_KINDS)[number]

export const WARRANTY_ELIGIBLE_ENGAGEMENT_STATUSES = [
  'active',
  'delivered',
  'aftercare',
  'closed',
] as const

export type WarrantyEligibleEngagementStatus =
  (typeof WARRANTY_ELIGIBLE_ENGAGEMENT_STATUSES)[number]

const nonEmptyIdSchema = z.string().trim().min(1).max(191)

const booleanQuerySchema = z.union([
  z.boolean(),
  z.enum(['true', 'false']).transform((value) => value === 'true'),
])

export const renewalReminderKindSchema = z.enum(RENEWAL_REMINDER_KINDS)

export const listRenewalsQuerySchema = z.object({
  engagementId: nonEmptyIdSchema.optional(),
  billingCustomerId: nonEmptyIdSchema.optional(),
  kind: renewalReminderKindSchema.optional(),
  withinDays: z.coerce.number().int().min(1).max(365).default(30),
  includeExpired: booleanQuerySchema.default(true),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
})

export type ListRenewalsQueryInput = z.input<typeof listRenewalsQuerySchema>
export type ListRenewalsQuery = z.output<typeof listRenewalsQuerySchema>

export const renewalReminderDraftSchema = z.object({
  id: z.string(),
  kind: renewalReminderKindSchema,
  status: z.literal('draft'),
  autoSent: z.literal(false),
  requiresHumanReview: z.literal(true),
  billingCustomerId: z.string(),
  customerName: z.string().nullable(),
  engagementId: z.string().nullable(),
  engagementKey: z.string().nullable(),
  engagementName: z.string().nullable(),
  agreementId: z.string().nullable(),
  agreementNumber: z.number().int().nullable(),
  agreementTitle: z.string().nullable(),
  dueAt: z.number().int(),
  daysRemaining: z.number().int(),
  isExpired: z.boolean(),
  recipientContactId: z.string().nullable(),
  recipientName: z.string().nullable(),
  recipientEmail: z.string().nullable(),
  /** True when Billing could not be read, so the recipient fields are unknown rather than empty. */
  recipientUnavailable: z.boolean(),
  subject: z.string(),
  body: z.string(),
})

export type RenewalReminderDraftDto = z.infer<typeof renewalReminderDraftSchema>
