import { z } from 'zod'

export const CONTACT_CAPABILITIES = [
  'view',
  'request',
  'comment',
  'review',
  'approve_scope',
  'approve_spend',
  'sign',
  'view_invoices',
] as const

export const CONTACT_SCOPE_TYPES = ['engagement', 'project'] as const

export type ContactCapability = (typeof CONTACT_CAPABILITIES)[number]
export type ContactScopeType = (typeof CONTACT_SCOPE_TYPES)[number]

const id = z.string().trim().min(1)

export const contactCapabilitySchema = z.enum(CONTACT_CAPABILITIES)
export const contactScopeTypeSchema = z.enum(CONTACT_SCOPE_TYPES)

const capabilitiesSchema = z
  .array(contactCapabilitySchema)
  .min(1)
  .max(CONTACT_CAPABILITIES.length)
  .refine((items) => new Set(items).size === items.length, {
    message: 'Capabilities must be unique.',
  })

export const inviteContactAccessSchema = z.strictObject({
  contactId: id,
  billingCustomerId: id,
  scopeType: contactScopeTypeSchema,
  scopeId: id,
  capabilities: capabilitiesSchema,
  expiresAt: z.number().int().positive().nullable().optional(),
})

export const updateContactAccessSchema = z
  .strictObject({
    capabilities: capabilitiesSchema.optional(),
    expiresAt: z.number().int().positive().nullable().optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: 'Provide capabilities or expiresAt.',
  })

export const listContactAccessQuerySchema = z.object({
  billingCustomerId: id.optional(),
  contactId: id.optional(),
  scopeType: contactScopeTypeSchema.optional(),
  scopeId: id.optional(),
  includeRevoked: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
})

export type InviteContactAccessInput = z.infer<typeof inviteContactAccessSchema>
export type UpdateContactAccessInput = z.infer<typeof updateContactAccessSchema>
export type ListContactAccessQuery = z.infer<typeof listContactAccessQuerySchema>

/** Capability required to decide an approval, by subject type. */
export function approvalCapabilities(
  subjectType: string,
  options: { spend?: boolean } = {}
): ContactCapability[] | null {
  if (subjectType === 'scope_baseline') return ['approve_scope']
  if (subjectType === 'change_order')
    return options.spend ? ['approve_scope', 'approve_spend'] : ['approve_scope']
  if (subjectType === 'deliverable') return ['review']
  return null
}
