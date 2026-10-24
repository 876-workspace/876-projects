import { z } from 'zod'

export const teamAccessModeSchema = z.enum(['open', 'closed', 'private'])
export const teamRoleSchema = z.enum(['owner', 'member'])
export const nonMemberAccessSchema = z.enum([
  'view',
  'comment',
  'contribute',
  'none',
])
export const membershipSourceTypeSchema = z.enum([
  'direct',
  'org_group',
  'org_default',
  'migration',
  'child_team_requirement',
  'system',
])
export type TeamRole = z.infer<typeof teamRoleSchema>
export type TeamAccessMode = z.infer<typeof teamAccessModeSchema>
export type MembershipSource = {
  sourceType: z.infer<typeof membershipSourceTypeSchema>
  sourceId: string
  grantedRole: TeamRole
}

export const TEAM_FLAGS = [
  'projects_teams_schema',
  'projects_teams_ui',
  'projects_issue_team_shadow',
  'projects_issue_team_required',
  'projects_team_issue_numbering',
  'projects_team_access_audit',
  'projects_team_access_enforcement',
  'projects_closed_teams',
  'projects_private_teams',
  'projects_team_group_sync',
  'projects_team_hierarchy',
  'projects_team_workflows',
  'projects_team_cycles',
  'projects_agent_team_access',
  'projects_teamspaces',
] as const
export type TeamFlag = (typeof TEAM_FLAGS)[number]
export const TEAM_ENTITLEMENTS = [
  'teams.max',
  'teams.private',
  'teams.hierarchyDepth',
  'teams.groupSync',
  'teams.perTeamPolicy',
  'teamspaces.private',
] as const

export const createTeamSchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  key: z.string().regex(/^[A-Z][A-Z0-9]{1,9}$/),
  slug: z
    .string()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .max(120),
  description: z.string().max(10000).nullable().optional(),
  icon: z.string().max(128).nullable().optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullable()
    .optional(),
  // Closed/private are deliberately unavailable until every content surface is gated.
  accessMode: z.literal('open').default('open'),
  nonMemberAccess: nonMemberAccessSchema.default('contribute'),
  allowGuests: z.boolean().default(false),
  timezone: z.string().max(100).nullable().optional(),
})
export const updateTeamSchema = z
  .strictObject({
    ...createTeamSchema.omit({ key: true, slug: true }).shape,
    // Creation defaults must never reset settings on a partial update.
    accessMode: z.literal('open'),
    nonMemberAccess: nonMemberAccessSchema,
    allowGuests: z.boolean(),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one Team field is required.',
  })
export const teamMemberInputSchema = z.strictObject({
  membershipId: z.string().min(1),
  role: teamRoleSchema.default('member'),
})
export type CreateTeamInput = z.input<typeof createTeamSchema>
export type UpdateTeamInput = z.infer<typeof updateTeamSchema>

export type SerializedTeam = {
  object: 'projects.team'
  id: string
  tenantId: string
  name: string
  key: string
  slug: string
  description: string | null
  icon: string | null
  color: string | null
  accessMode: TeamAccessMode
  nonMemberAccess: z.infer<typeof nonMemberAccessSchema>
  allowGuests: boolean
  status: 'active' | 'retired'
  timezone: string | null
  retiredAt: number | null
  createdAt: number
  updatedAt: number
}

export const serializedTeamSchema = z.object({
  object: z.literal('projects.team'),
  id: z.string(),
  tenantId: z.string(),
  name: z.string(),
  key: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  icon: z.string().nullable(),
  color: z.string().nullable(),
  accessMode: teamAccessModeSchema,
  nonMemberAccess: nonMemberAccessSchema,
  allowGuests: z.boolean(),
  status: z.enum(['active', 'retired']),
  timezone: z.string().nullable(),
  retiredAt: z.number().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
}) satisfies z.ZodType<SerializedTeam>

export const serializedTeamMemberSchema = z.object({
  id: z.string(),
  tenantId: z.string(),
  teamId: z.string(),
  membershipId: z.string(),
  effectiveRole: teamRoleSchema,
  status: z.enum(['active', 'inactive']),
  createdAt: z.number(),
  updatedAt: z.number(),
  sources: z.array(
    z.object({
      id: z.string(),
      sourceType: membershipSourceTypeSchema,
      sourceId: z.string(),
      grantedRole: teamRoleSchema,
      createdAt: z.number(),
    })
  ),
})
