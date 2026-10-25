import { z } from 'zod'

export const docsTeamspaceAccessModeSchema = z.enum(['open', 'closed', 'private'])
export const docsTeamspaceStatusSchema = z.enum(['active', 'archived'])
export const docsTeamspaceSourceTypeSchema = z.enum([
  'direct',
  'org_group',
  'org_default',
  'team_link',
  'migration',
  'system',
])

export const createDocsTeamspaceSchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(120),
  description: z.string().trim().max(10000).nullable().optional(),
  icon: z.string().trim().max(128).nullable().optional(),
  accessMode: docsTeamspaceAccessModeSchema.default('open'),
  allowGuests: z.boolean().default(false),
  isDefault: z.boolean().default(false),
})

export const updateDocsTeamspaceSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(10000).nullable().optional(),
    icon: z.string().trim().max(128).nullable().optional(),
    accessMode: docsTeamspaceAccessModeSchema.optional(),
    allowGuests: z.boolean().optional(),
    isDefault: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0)

export type CreateDocsTeamspaceInput = z.input<typeof createDocsTeamspaceSchema>
export type UpdateDocsTeamspaceInput = z.infer<typeof updateDocsTeamspaceSchema>

export type DocsTeamspace = {
  object: 'projects.docs-teamspace'
  id: string
  tenantId: string
  name: string
  slug: string
  description: string | null
  icon: string | null
  accessMode: z.infer<typeof docsTeamspaceAccessModeSchema>
  allowGuests: boolean
  status: z.infer<typeof docsTeamspaceStatusSchema>
  isDefault: boolean
  createdByMembershipId: string | null
  createdAt: number
  updatedAt: number
  archivedAt: number | null
}

export const docsTeamspaceSchema: z.ZodType<DocsTeamspace> = z.object({
  object: z.literal('projects.docs-teamspace'),
  id: z.string(),
  tenantId: z.string(),
  name: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  icon: z.string().nullable(),
  accessMode: docsTeamspaceAccessModeSchema,
  allowGuests: z.boolean(),
  status: docsTeamspaceStatusSchema,
  isDefault: z.boolean(),
  createdByMembershipId: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
  archivedAt: z.number().nullable(),
})

export type DocsTeamspaceMember = {
  membershipId: string
  status: 'active' | 'inactive'
  sources: Array<{
    sourceType: z.infer<typeof docsTeamspaceSourceTypeSchema>
    sourceId: string
  }>
}
