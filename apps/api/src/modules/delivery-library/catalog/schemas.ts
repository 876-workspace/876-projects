import { z } from 'zod'

import { gitCommitShaPinSchema, nonEmptyStringSchema } from '../types.js'

export const OFFERING_KINDS = ['website', 'application', 'integration', 'consulting'] as const
export const OFFERING_STATUSES = ['active', 'retired'] as const
export const CAPABILITY_KINDS = ['base', 'addon', 'integration'] as const
export const PRICING_MODES = ['fixed', 'per_unit'] as const
export const SELECTION_STATUSES = ['selected', 'generated', 'superseded'] as const

const text = (max: number) => nonEmptyStringSchema.max(max)

export const catalogRequirementSchema = z.strictObject({
  title: text(300),
  summary: text(2000),
  acceptanceCriteria: z.array(text(2000)).min(1).max(50),
  priority: z.enum(['urgent', 'high', 'medium', 'low']).default('medium'),
  exclusions: z.array(text(2000)).max(50).default([]),
})
export type CatalogRequirement = z.infer<typeof catalogRequirementSchema>

export const integrationTargetSchema = z.strictObject({
  name: text(200),
  setup: text(4000),
  access: text(4000),
})
export type IntegrationTarget = z.infer<typeof integrationTargetSchema>

const effortSchema = z.number().min(0).max(100_000)

export const createOfferingSchema = z.strictObject({
  name: text(200),
  kind: z.enum(OFFERING_KINDS),
  description: text(4000),
  status: z.enum(OFFERING_STATUSES).default('active'),
})
export const updateOfferingSchema = z
  .strictObject({
    name: text(200).optional(),
    kind: z.enum(OFFERING_KINDS).optional(),
    description: text(4000).optional(),
    status: z.enum(OFFERING_STATUSES).optional(),
    baseCapabilityId: nonEmptyStringSchema.nullable().optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: 'Provide at least one field to update.',
  })

const capabilityFields = {
  offeringId: nonEmptyStringSchema.nullable(),
  name: text(200),
  description: text(4000),
  kind: z.enum(CAPABILITY_KINDS),
  requirements: z.array(catalogRequirementSchema).max(50),
  effortMinHours: effortSchema,
  effortMaxHours: effortSchema,
  integrationTarget: integrationTargetSchema.nullable(),
}

function checkCapability(
  value: {
    kind?: string
    integrationTarget?: unknown
    effortMinHours?: number
    effortMaxHours?: number
  },
  ctx: z.RefinementCtx,
): void {
  if (value.kind === 'integration' && !value.integrationTarget) {
    ctx.addIssue({
      code: 'custom',
      path: ['integrationTarget'],
      message: 'An integration capability must name its integration target.',
    })
  }
  if (
    value.effortMinHours !== undefined &&
    value.effortMaxHours !== undefined &&
    value.effortMaxHours < value.effortMinHours
  ) {
    ctx.addIssue({
      code: 'custom',
      path: ['effortMaxHours'],
      message: 'effortMaxHours must be greater than or equal to effortMinHours.',
    })
  }
}

export const createCapabilitySchema = z
  .strictObject({
    ...capabilityFields,
    offeringId: capabilityFields.offeringId.default(null),
    integrationTarget: capabilityFields.integrationTarget.default(null),
    requirements: capabilityFields.requirements.default([]),
  })
  .superRefine(checkCapability)

export const updateCapabilitySchema = z
  .strictObject({
    name: capabilityFields.name.optional(),
    description: capabilityFields.description.optional(),
    kind: capabilityFields.kind.optional(),
    requirements: capabilityFields.requirements.optional(),
    effortMinHours: effortSchema.optional(),
    effortMaxHours: effortSchema.optional(),
    integrationTarget: capabilityFields.integrationTarget.optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: 'Provide at least one field to update.',
  })
  .superRefine(checkCapability)

export const createPriceLinkSchema = z
  .strictObject({
    billingItemId: nonEmptyStringSchema.max(200),
    pricing: z.enum(PRICING_MODES),
    unitLabel: text(60).nullable().default(null),
  })
  .superRefine((value, ctx) => {
    if (value.pricing === 'per_unit' && !value.unitLabel) {
      ctx.addIssue({
        code: 'custom',
        path: ['unitLabel'],
        message: 'A per-unit price link needs a unit label.',
      })
    }
    if (value.pricing === 'fixed' && value.unitLabel) {
      ctx.addIssue({
        code: 'custom',
        path: ['unitLabel'],
        message: 'A fixed price link has no unit label.',
      })
    }
  })

export const createStarterLinkSchema = z.strictObject({
  path: text(400),
  commitSha: gitCommitShaPinSchema,
})

export const selectedCapabilitySchema = z.strictObject({
  capabilityId: nonEmptyStringSchema,
  quantity: z.number().int().min(1).max(1_000_000).default(1),
})
export type SelectedCapability = z.infer<typeof selectedCapabilitySchema>

export const createSelectionSchema = z.strictObject({
  engagementId: nonEmptyStringSchema,
  offeringId: nonEmptyStringSchema,
  capabilities: z.array(selectedCapabilitySchema).min(1).max(100),
})
export type CreateSelectionInput = z.infer<typeof createSelectionSchema>

export const generateSelectionSchema = z.strictObject({
  projectId: nonEmptyStringSchema.optional(),
  projectName: text(120).optional(),
  authorUserId: nonEmptyStringSchema.optional(),
})
export type GenerateSelectionInput = z.infer<typeof generateSelectionSchema>

export const listOfferingsQuerySchema = z.object({
  status: z.enum(OFFERING_STATUSES).optional(),
})
export const listCapabilitiesQuerySchema = z.object({
  offeringId: nonEmptyStringSchema.optional(),
})
export const catalogQuerySchema = z.object({
  offeringId: nonEmptyStringSchema.optional(),
  status: z.enum(OFFERING_STATUSES).optional(),
})
export const listSelectionsQuerySchema = z.object({
  engagementId: nonEmptyStringSchema,
})
