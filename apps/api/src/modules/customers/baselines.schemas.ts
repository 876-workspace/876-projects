import { z } from 'zod'

import type {
  ScopeBaselineDeliverableSnapshot,
  ScopeBaselineRequirementSnapshot,
  ScopeBaselineSnapshot,
} from './kernel/hash.js'

export const CHANGE_ORDER_STATUSES = [
  'draft',
  'assessed',
  'internal_review',
  'sent',
  'approved',
  'declined',
  'withdrawn',
  'expired',
  'scheduled',
  'implemented',
  'closed',
] as const

export type ChangeOrderStatus = (typeof CHANGE_ORDER_STATUSES)[number]

export const APPROVED_CHANGE_ORDER_STATUSES = [
  'approved',
  'scheduled',
  'implemented',
  'closed',
] as const satisfies readonly ChangeOrderStatus[]

export const EDITABLE_CHANGE_ORDER_STATUSES = [
  'draft',
  'assessed',
  'internal_review',
  'sent',
] as const satisfies readonly ChangeOrderStatus[]

export const SCOPE_CHANGE_KINDS = ['added', 'modified', 'removed'] as const

export type ScopeChangeKind = (typeof SCOPE_CHANGE_KINDS)[number]

const changeOrderStatusSchema = z.enum(CHANGE_ORDER_STATUSES)
const scopeChangeKindSchema = z.enum(SCOPE_CHANGE_KINDS)
const unixSecondsSchema = z.number().int().nonnegative()
const currencySchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z]{3}$/, 'Must be a 3-letter ISO currency code')
  .transform((value) => value.toUpperCase())

const minorUnitAmountSchema = z
  .union([
    z.number().int().nonnegative().safe(),
    z
      .string()
      .regex(/^(0|[1-9]\d*)$/, 'Use a non-negative integer minor-unit amount.'),
  ])
  .transform((value) => String(value))

export const scopeBaselineRequirementSnapshotSchema = z.strictObject({
  issueId: z.string().trim().min(1),
  title: z.string().trim().min(1).max(500),
  acceptance: z.array(z.string().trim().min(1).max(2000)).max(200).default([]),
}) satisfies z.ZodType<ScopeBaselineRequirementSnapshot>

export const scopeBaselineDeliverableSnapshotSchema = z.strictObject({
  id: z.string().trim().min(1),
  name: z.string().trim().min(1).max(300),
}) satisfies z.ZodType<ScopeBaselineDeliverableSnapshot>

export const scopeBaselinePriceReferenceSchema = z.strictObject({
  quoteId: z.string().trim().min(1).nullable().default(null),
})

export const scopeBaselineSnapshotSchema = z.strictObject({
  requirements: z
    .array(scopeBaselineRequirementSnapshotSchema)
    .max(500)
    .default([]),
  deliverables: z
    .array(scopeBaselineDeliverableSnapshotSchema)
    .max(500)
    .default([]),
  exclusions: z.array(z.string().trim().min(1).max(2000)).max(500).default([]),
  assumptions: z.array(z.string().trim().min(1).max(2000)).max(500).default([]),
  priceReference: scopeBaselinePriceReferenceSchema.default({ quoteId: null }),
}) satisfies z.ZodType<ScopeBaselineSnapshot>

export const listScopeBaselinesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
})

export type ListScopeBaselinesQuery = z.infer<
  typeof listScopeBaselinesQuerySchema
>

export const createScopeBaselineSchema = z
  .strictObject({
    snapshot: scopeBaselineSnapshotSchema.optional(),
    requirementIssueIds: z.array(z.string().trim().min(1)).max(500).optional(),
    requirements: z
      .array(scopeBaselineRequirementSnapshotSchema)
      .max(500)
      .optional(),
    deliverables: z
      .array(scopeBaselineDeliverableSnapshotSchema)
      .max(500)
      .optional(),
    exclusions: z.array(z.string().trim().min(1).max(2000)).max(500).optional(),
    assumptions: z
      .array(z.string().trim().min(1).max(2000))
      .max(500)
      .optional(),
    quoteId: z.string().trim().min(1).nullable().optional(),
    priceReference: scopeBaselinePriceReferenceSchema.optional(),
  })
  .refine(
    (value) =>
      !(
        value.snapshot !== undefined &&
        (value.requirementIssueIds !== undefined ||
          value.requirements !== undefined ||
          value.deliverables !== undefined ||
          value.exclusions !== undefined ||
          value.assumptions !== undefined ||
          value.quoteId !== undefined ||
          value.priceReference !== undefined)
      ),
    {
      message:
        'Provide either snapshot or top-level baseline fields, not both.',
    }
  )
  .refine(
    (value) =>
      !(value.quoteId !== undefined && value.priceReference !== undefined),
    {
      message: 'Provide either quoteId or priceReference, not both.',
      path: ['priceReference'],
    }
  )

export type CreateScopeBaselineInput = z.infer<typeof createScopeBaselineSchema>

export const updateScopeBaselineSchema = z
  .strictObject({
    snapshot: scopeBaselineSnapshotSchema.optional(),
    requirementIssueIds: z.array(z.string().trim().min(1)).max(500).optional(),
    requirements: z
      .array(scopeBaselineRequirementSnapshotSchema)
      .max(500)
      .optional(),
    deliverables: z
      .array(scopeBaselineDeliverableSnapshotSchema)
      .max(500)
      .optional(),
    exclusions: z.array(z.string().trim().min(1).max(2000)).max(500).optional(),
    assumptions: z
      .array(z.string().trim().min(1).max(2000))
      .max(500)
      .optional(),
    quoteId: z.string().trim().min(1).nullable().optional(),
    priceReference: scopeBaselinePriceReferenceSchema.optional(),
  })
  .refine(
    (value) =>
      !(
        value.snapshot !== undefined &&
        (value.requirementIssueIds !== undefined ||
          value.requirements !== undefined ||
          value.deliverables !== undefined ||
          value.exclusions !== undefined ||
          value.assumptions !== undefined ||
          value.quoteId !== undefined ||
          value.priceReference !== undefined)
      ),
    {
      message:
        'Provide either snapshot or top-level baseline fields, not both.',
    }
  )
  .refine(
    (value) =>
      !(value.quoteId !== undefined && value.priceReference !== undefined),
    {
      message: 'Provide either quoteId or priceReference, not both.',
      path: ['priceReference'],
    }
  )
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    { message: 'Provide at least one field to update.' }
  )

export type UpdateScopeBaselineInput = z.infer<typeof updateScopeBaselineSchema>

export const changeOrderScopeChangeItemSchema = z
  .strictObject({
    kind: scopeChangeKindSchema,
    requirementId: z.string().trim().min(1).optional(),
    title: z.string().trim().min(1).max(500).optional(),
    acceptance: z
      .array(z.string().trim().min(1).max(2000))
      .max(200)
      .default([]),
  })
  .refine(
    (item) => item.requirementId !== undefined || item.title !== undefined,
    { message: 'Each scope change entry must include requirementId or title.' }
  )

export const changeOrderEffortEstimateSchema = z
  .strictObject({
    low: z.number().nonnegative(),
    high: z.number().nonnegative(),
    unit: z.literal('hours').default('hours'),
    assumptions: z.string().trim().min(1).max(2000).optional(),
  })
  .refine((estimate) => estimate.high >= estimate.low, {
    message: 'effortEstimate.high must be greater than or equal to low.',
    path: ['high'],
  })

/**
 * Structured non-monetary change-order impact assessment aligned with
 * the estimator prompt (`ESTIMATOR_GUIDANCE_PROMPT`). Amounts live strictly in
 * `@876/billing`.
 */
export const changeOrderImpactSchema = z.strictObject({
  scopeChanges: z.array(changeOrderScopeChangeItemSchema).max(500).default([]),
  scheduleImpact: z.string().trim().min(1).max(2000).default('unknown'),
  effortEstimate: changeOrderEffortEstimateSchema.nullable().default(null),
  risks: z.array(z.string().trim().min(1).max(1000)).max(200).default([]),
  dependenciesOnClient: z
    .array(z.string().trim().min(1).max(1000))
    .max(200)
    .default([]),
  openQuestions: z
    .array(z.string().trim().min(1).max(1000))
    .max(200)
    .default([]),
})

export type ChangeOrderImpact = z.infer<typeof changeOrderImpactSchema>

export const EMPTY_CHANGE_ORDER_IMPACT: ChangeOrderImpact = {
  scopeChanges: [],
  scheduleImpact: 'unknown',
  effortEstimate: null,
  risks: [],
  dependenciesOnClient: [],
  openQuestions: [],
}

export const changeOrderImpactInputSchema = z.strictObject({
  scopeChanges: z.array(changeOrderScopeChangeItemSchema).max(500).optional(),
  scheduleImpact: z.string().trim().min(1).max(2000).optional(),
  effortEstimate: changeOrderEffortEstimateSchema.nullable().optional(),
  risks: z.array(z.string().trim().min(1).max(1000)).max(200).optional(),
  dependenciesOnClient: z
    .array(z.string().trim().min(1).max(1000))
    .max(200)
    .optional(),
  openQuestions: z
    .array(z.string().trim().min(1).max(1000))
    .max(200)
    .optional(),
})

export type ChangeOrderImpactInput = z.infer<
  typeof changeOrderImpactInputSchema
>

export const listChangeOrdersQuerySchema = z.object({
  engagementId: z.string().trim().min(1).optional(),
  status: changeOrderStatusSchema.optional(),
  fromBaselineId: z.string().trim().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
})

export type ListChangeOrdersQuery = z.infer<typeof listChangeOrdersQuerySchema>

export const createChangeOrderSchema = z.strictObject({
  engagementId: z.string().trim().min(1),
  fromBaselineId: z.string().trim().min(1),
  title: z.string().trim().min(1).max(300),
  impact: changeOrderImpactInputSchema.optional(),
  issueIds: z.array(z.string().trim().min(1)).max(200).optional(),
  clientRequestIds: z.array(z.string().trim().min(1)).max(200).optional(),
  quoteId: z.string().trim().min(1).nullable().optional(),
})

export type CreateChangeOrderInput = z.infer<typeof createChangeOrderSchema>

export const updateChangeOrderSchema = z
  .strictObject({
    title: z.string().trim().min(1).max(300).optional(),
    impact: changeOrderImpactInputSchema.optional(),
    quoteId: z.string().trim().min(1).nullable().optional(),
  })
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    { message: 'Provide at least one field to update.' }
  )

export type UpdateChangeOrderInput = z.infer<typeof updateChangeOrderSchema>

export const transitionChangeOrderSchema = z.strictObject({
  status: changeOrderStatusSchema,
})

export type TransitionChangeOrderInput = z.infer<
  typeof transitionChangeOrderSchema
>

export const linkChangeOrderIssuesSchema = z
  .strictObject({
    issueIds: z.array(z.string().trim().min(1)).max(200),
    mode: z.enum(['add', 'replace']).default('add'),
  })
  .refine((value) => value.mode === 'replace' || value.issueIds.length > 0, {
    message: 'Provide at least one issueId when linking issues.',
    path: ['issueIds'],
  })

export type LinkChangeOrderIssuesInput = z.infer<
  typeof linkChangeOrderIssuesSchema
>

export const billingQuoteLineInputSchema = z.strictObject({
  itemId: z.string().trim().min(1).nullable().optional(),
  priceId: z.string().trim().min(1).nullable().optional(),
  description: z.string().trim().min(1).max(2000).nullable().optional(),
  quantity: z.number().int().min(1).max(1_000_000).optional(),
  unitAmount: minorUnitAmountSchema.nullable().optional(),
  taxAmount: minorUnitAmountSchema.optional(),
  discountAmount: minorUnitAmountSchema.optional(),
})

export type BillingQuoteLineInput = z.infer<typeof billingQuoteLineInputSchema>

export const createChangeOrderQuoteSchema = z.strictObject({
  priceListId: z.string().trim().min(1).nullable().optional(),
  currency: currencySchema.optional(),
  issueAt: unixSecondsSchema.optional(),
  expiresAt: unixSecondsSchema.optional(),
  notes: z.string().trim().min(1).max(2000).nullable().optional(),
  terms: z.string().trim().min(1).max(2000).nullable().optional(),
  lines: z.array(billingQuoteLineInputSchema).min(1).max(100),
  idempotencyKey: z.string().trim().min(1).max(255).optional(),
  replace: z.boolean().optional(),
})

export type CreateChangeOrderQuoteInput = z.infer<
  typeof createChangeOrderQuoteSchema
>

export const promoteChangeOrderToBaselineSchema = z
  .strictObject({
    requirementIssueIds: z.array(z.string().trim().min(1)).max(500).optional(),
    requirements: z
      .array(scopeBaselineRequirementSnapshotSchema)
      .max(500)
      .optional(),
    removeIssueIds: z.array(z.string().trim().min(1)).max(500).optional(),
    deliverables: z
      .array(scopeBaselineDeliverableSnapshotSchema)
      .max(500)
      .optional(),
    exclusions: z.array(z.string().trim().min(1).max(2000)).max(500).optional(),
    assumptions: z
      .array(z.string().trim().min(1).max(2000))
      .max(500)
      .optional(),
    quoteId: z.string().trim().min(1).nullable().optional(),
    linkChangeOrderApproval: z.boolean().optional(),
  })
  .default({})

export type PromoteChangeOrderToBaselineInput = z.infer<
  typeof promoteChangeOrderToBaselineSchema
>

export const delegationCheckSchema = z.strictObject({
  issueIds: z.array(z.string().trim().min(1)).min(1).max(200),
  enforce: z.boolean().optional(),
})

export type DelegationCheckInput = z.infer<typeof delegationCheckSchema>
