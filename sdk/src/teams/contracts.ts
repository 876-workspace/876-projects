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
  // The API accepts the complete contract, while its server-side feature and
  // entitlement gates keep Closed/Private unavailable until auth rollout.
  accessMode: teamAccessModeSchema.default('open'),
  nonMemberAccess: nonMemberAccessSchema.default('contribute'),
  allowGuests: z.boolean().default(false),
  timezone: z.string().max(100).nullable().optional(),
  triageEnabled: z.boolean().optional(),
  triageApiEnabled: z.boolean().optional(),
  triageOwnerUserId: z.string().trim().min(1).nullable().optional(),
  triageRotationUserIds: z.array(z.string().trim().min(1)).max(50).optional(),
})
export const updateTeamSchema = z
  .strictObject({
    ...createTeamSchema.omit({ key: true, slug: true }).shape,
    // Creation defaults must never reset settings on a partial update.
    accessMode: teamAccessModeSchema,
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

export const teamHierarchyPreviewSchema = z.object({
  change: z.object({
    teamId: z.string(),
    fromParentTeamId: z.string().nullable(),
    toParentTeamId: z.string().nullable(),
    affectedTeamIds: z.array(z.string()),
    currentDepth: z.number().int(),
    resultingDepth: z.number().int(),
  }),
  teamUpdatedAt: z.number(),
  membershipEffects: z.object({
    eligibleDescendantMemberships: z.number().int(),
    guestMembershipsExempt: z.number().int(),
    ineligibleMemberships: z.number().int(),
    parentMembershipSourcesAdded: z.number().int(),
    parentMembershipSourcesRemoved: z.number().int(),
  }),
  inheritedConfigurations: z.object({
    workflowConflicts: z.array(z.string()),
    cycleConflicts: z.array(z.string()),
  }),
})
export type TeamHierarchyPreview = z.infer<typeof teamHierarchyPreviewSchema>

export type SerializedTeam = {
  object: 'projects.team'
  id: string
  tenantId: string
  name: string
  key: string
  slug: string
  parentTeamId?: string | null
  description: string | null
  icon: string | null
  color: string | null
  accessMode: TeamAccessMode
  nonMemberAccess: z.infer<typeof nonMemberAccessSchema>
  allowGuests: boolean
  triageEnabled: boolean
  triageApiEnabled: boolean
  triageOwnerUserId: string | null
  triageRotationUserIds: string[]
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
  parentTeamId: z.string().nullable().optional(),
  description: z.string().nullable(),
  icon: z.string().nullable(),
  color: z.string().nullable(),
  accessMode: teamAccessModeSchema,
  nonMemberAccess: nonMemberAccessSchema,
  allowGuests: z.boolean(),
  triageEnabled: z.boolean(),
  triageApiEnabled: z.boolean(),
  triageOwnerUserId: z.string().nullable(),
  triageRotationUserIds: z.array(z.string()),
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

export const serializedProjectTeamSchema = z.object({
  object: z.literal('projects.project_team'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  teamId: z.string(),
  role: z.enum(['lead', 'contributor']),
  createdAt: z.number(),
  team: serializedTeamSchema,
})
export type SerializedProjectTeam = z.infer<typeof serializedProjectTeamSchema>

export const BINDING_SYNC_STATUSES = ['success', 'failed'] as const
export const bindingSyncStatusSchema = z.enum(BINDING_SYNC_STATUSES)
export type BindingSyncStatus = z.infer<typeof bindingSyncStatusSchema>

export const serializedTeamGroupBindingSchema = z.object({
  object: z.literal('projects.team_group_binding'),
  id: z.string(),
  tenantId: z.string(),
  teamId: z.string(),
  orgGroupId: z.string(),
  syncMode: z.literal('additive'),
  onUnbind: z.enum(['remove_group_sourced', 'convert_to_direct']),
  status: z.enum(['active', 'paused']),
  lastSyncedAt: z.number().nullable(),
  lastSyncStatus: bindingSyncStatusSchema.nullable(),
  lastSyncError: z.string().nullable(),
  createdByMembershipId: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type SerializedTeamGroupBinding = z.infer<
  typeof serializedTeamGroupBindingSchema
>

export const teamGroupSyncResultSchema = z.object({
  groupId: z.string(),
  addedMembershipCount: z.number().int().nonnegative(),
  removedGroupSourceCount: z.number().int().nonnegative(),
  retainedMembershipCount: z.number().int().nonnegative(),
  skippedIneligibleCount: z.number().int().nonnegative(),
  lastSyncedAt: z.number(),
})
export const teamGroupUnbindPreviewSchema = z.object({
  bindingId: z.string(),
  groupId: z.string(),
  affectedMemberships: z.number().int().nonnegative(),
  retainedMemberships: z.number().int().nonnegative(),
  membershipLosses: z.number().int().nonnegative(),
  convertibleMemberships: z.number().int().nonnegative(),
  members: z.array(
    z.object({
      membershipId: z.string(),
      roleBefore: teamRoleSchema,
      retainedByOtherSource: z.boolean(),
      roleAfterRemoval: teamRoleSchema.nullable(),
      wouldConvertToDirect: z.boolean(),
    })
  ),
})
export const teamGroupUnbindResultSchema = z.object({
  bindingId: z.string(),
  groupId: z.string(),
  choice: z.enum(['remove_group_sourced', 'convert_to_direct']),
  convertedMembershipCount: z.number().int().nonnegative(),
  retainedMembershipCount: z.number().int().nonnegative(),
  removedMembershipCount: z.number().int().nonnegative(),
})

export const projectsPeopleProjectionSchema = z.object({
  membershipId: z.string(),
  status: z.string(),
  memberType: z.enum(['member', 'guest', 'unknown']),
  projectsAccess: z.boolean(),
  teams: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      key: z.string(),
      role: teamRoleSchema,
      sources: z.array(
        z.object({ sourceType: z.string(), sourceId: z.string() })
      ),
    })
  ),
  projects: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      role: z.enum(['lead', 'editor', 'viewer']),
    })
  ),
})
