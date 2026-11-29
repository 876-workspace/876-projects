import { z } from 'zod'

export const CUSTOMER_PROJECT_ROLES = [
  'primary',
  'sponsor',
  'partner',
  'stakeholder',
] as const

export type CustomerProjectRole = (typeof CUSTOMER_PROJECT_ROLES)[number]

export const ENGAGEMENT_TYPES = [
  'build',
  'enhancement',
  'maintenance',
  'consulting',
  'discovery',
  'support',
] as const

export type EngagementType = (typeof ENGAGEMENT_TYPES)[number]

export const ENGAGEMENT_STATUSES = [
  'inquiry',
  'discovery',
  'proposed',
  'agreed',
  'active',
  'delivered',
  'aftercare',
  'closed',
  'cancelled',
  'on_hold',
] as const

export type EngagementStatus = (typeof ENGAGEMENT_STATUSES)[number]

export const ENGAGEMENT_PROJECT_ROLES = ['primary', 'affected'] as const

export type EngagementProjectRole = (typeof ENGAGEMENT_PROJECT_ROLES)[number]

export const BILLING_BASES = [
  'non-billable',
  'fixed',
  'hourly',
  'daily',
] as const

export type BillingBasis = (typeof BILLING_BASES)[number]

const customerProjectRoleSchema = z.enum(CUSTOMER_PROJECT_ROLES)
const engagementTypeSchema = z.enum(ENGAGEMENT_TYPES)
const engagementStatusSchema = z.enum(ENGAGEMENT_STATUSES)
const engagementProjectRoleSchema = z.enum(ENGAGEMENT_PROJECT_ROLES)
const billingBasisSchema = z.enum(BILLING_BASES)
const unixSecondsSchema = z.number().int().nonnegative()
const currencySchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z]{3}$/, 'Must be a 3-letter ISO currency code')
  .transform((value) => value.toUpperCase())

const booleanQuerySchema = z.union([
  z.boolean(),
  z.enum(['true', 'false']).transform((value) => value === 'true'),
])

const customerStatusFilterSchema = z
  .enum(['ACTIVE', 'ARCHIVED', 'active', 'archived'])
  .transform((value) => value.toUpperCase() as 'ACTIVE' | 'ARCHIVED')

export const listCustomersQuerySchema = z.object({
  q: z.string().trim().min(1).max(200).optional(),
  status: customerStatusFilterSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  startingAfter: z.string().trim().min(1).optional(),
  endingBefore: z.string().trim().min(1).optional(),
})

export type ListCustomersQuery = z.infer<typeof listCustomersQuerySchema>

export const listCustomerLinksQuerySchema = z.object({
  projectId: z.string().trim().min(1).optional(),
  billingCustomerId: z.string().trim().min(1).optional(),
  role: customerProjectRoleSchema.optional(),
  isPrimary: booleanQuerySchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
})

export type ListCustomerLinksQuery = z.infer<typeof listCustomerLinksQuerySchema>

export const linkProjectCustomerSchema = z
  .strictObject({
    billingCustomerId: z.string().trim().min(1),
    role: customerProjectRoleSchema.optional(),
    isPrimary: z.boolean().optional(),
  })
  .refine((value) => !(value.role === 'primary' && value.isPrimary === false), {
    message: 'Primary role cannot have isPrimary set to false.',
    path: ['isPrimary'],
  })

export type LinkProjectCustomerInput = z.infer<typeof linkProjectCustomerSchema>

export const updateProjectCustomerLinkSchema = z
  .strictObject({
    role: customerProjectRoleSchema.optional(),
    isPrimary: z.boolean().optional(),
  })
  .refine(
    (value) => value.role !== undefined || value.isPrimary !== undefined,
    { message: 'Provide at least one field to update.' }
  )
  .refine((value) => !(value.role === 'primary' && value.isPrimary === false), {
    message: 'Primary role cannot have isPrimary set to false.',
    path: ['isPrimary'],
  })

export type UpdateProjectCustomerLinkInput = z.infer<
  typeof updateProjectCustomerLinkSchema
>

export const listEngagementsQuerySchema = z.object({
  billingCustomerId: z.string().trim().min(1).optional(),
  projectId: z.string().trim().min(1).optional(),
  status: engagementStatusSchema.optional(),
  type: engagementTypeSchema.optional(),
  q: z.string().trim().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
})

export type ListEngagementsQuery = z.infer<typeof listEngagementsQuerySchema>

export const createEngagementSchema = z.strictObject({
  billingCustomerId: z.string().trim().min(1),
  billingProjectId: z.string().trim().min(1).nullable().optional(),
  name: z.string().trim().min(1).max(200),
  type: engagementTypeSchema.default('build'),
  status: engagementStatusSchema.optional(),
  ownerUserId: z.string().trim().min(1),
  primaryContactId: z.string().trim().min(1).nullable().optional(),
  startsAt: unixSecondsSchema.nullable().optional(),
  targetEndAt: unixSecondsSchema.nullable().optional(),
  warrantyEndsAt: unixSecondsSchema.nullable().optional(),
  coverageNotes: z.string().trim().max(5000).nullable().optional(),
  billingBasis: billingBasisSchema.optional(),
  currency: currencySchema.optional(),
  projects: z
    .array(
      z.strictObject({
        projectId: z.string().trim().min(1),
        role: engagementProjectRoleSchema.optional(),
      })
    )
    .max(50)
    .optional(),
})

export type CreateEngagementInput = z.infer<typeof createEngagementSchema>

export const updateEngagementSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(200).optional(),
    type: engagementTypeSchema.optional(),
    status: engagementStatusSchema.optional(),
    ownerUserId: z.string().trim().min(1).optional(),
    billingProjectId: z.string().trim().min(1).nullable().optional(),
    primaryContactId: z.string().trim().min(1).nullable().optional(),
    startsAt: unixSecondsSchema.nullable().optional(),
    targetEndAt: unixSecondsSchema.nullable().optional(),
    completedAt: unixSecondsSchema.nullable().optional(),
    warrantyEndsAt: unixSecondsSchema.nullable().optional(),
    coverageNotes: z.string().trim().max(5000).nullable().optional(),
    billingBasis: billingBasisSchema.optional(),
    currency: currencySchema.optional(),
  })
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    { message: 'Provide at least one field to update.' }
  )

export type UpdateEngagementInput = z.infer<typeof updateEngagementSchema>

export const transitionEngagementSchema = z.strictObject({
  status: engagementStatusSchema,
  billingProjectId: z.string().trim().min(1).optional(),
  billingBasis: billingBasisSchema.optional(),
  currency: currencySchema.optional(),
})

export type TransitionEngagementInput = z.infer<
  typeof transitionEngagementSchema
>

export const linkEngagementProjectSchema = z.strictObject({
  projectId: z.string().trim().min(1),
  role: engagementProjectRoleSchema.optional(),
})

export type LinkEngagementProjectInput = z.infer<
  typeof linkEngagementProjectSchema
>
