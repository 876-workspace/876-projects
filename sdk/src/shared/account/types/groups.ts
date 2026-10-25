import * as z from 'zod'

export const sdk876OrgGroupSchema = z.strictObject({
  object: z.literal('org_group'),
  id: z.string(),
  organization_id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  status: z.string(),
  deleted_at: z.number().int().nullable(),
  deleted_by: z.string().nullable(),
  deletion_reason: z.string().nullable(),
  created_at: z.number().int(),
  updated_at: z.number().int(),
})

export const sdk876OrgGroupListSchema = z.strictObject({
  object: z.literal('list'),
  data: z.array(sdk876OrgGroupSchema),
  has_more: z.boolean(),
  total_count: z.number().nullable().optional(),
  url: z.string(),
})

export const sdk876OrgGroupCreateParamsSchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).nullable().optional(),
  status: z.enum(['active', 'archived']).optional(),
})

export const sdk876OrgGroupUpdateParamsSchema = z.strictObject({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(500).nullable().optional(),
  status: z.enum(['active', 'archived']).optional(),
})

export const sdk876DeletedOrgGroupSchema = z.strictObject({
  object: z.literal('org_group'),
  id: z.string(),
  deleted: z.literal(true),
})

export const sdk876OrgGroupMemberSchema = z.strictObject({
  object: z.literal('org_group_member'),
  id: z.string(),
  group_id: z.string(),
  membership_id: z.string(),
  user_id: z.string().nullable(),
  added_by: z.string().nullable(),
  created_at: z.number().int(),
})

export const sdk876OrgGroupMemberListSchema = z.strictObject({
  object: z.literal('list'),
  data: z.array(sdk876OrgGroupMemberSchema),
  has_more: z.boolean(),
  total_count: z.number().nullable().optional(),
  url: z.string(),
})

export const sdk876OrgGroupMemberAddParamsSchema = z.strictObject({
  membership_id: z.string().min(1),
})

export const sdk876DeletedOrgGroupMemberSchema = z.strictObject({
  object: z.literal('org_group_member'),
  id: z.string(),
  deleted: z.literal(true),
})

export const sdk876OrgGroupAppAssignmentSchema = z.strictObject({
  object: z.literal('org_group_app_assignment'),
  id: z.string(),
  group_id: z.string(),
  app_id: z.string(),
  app_role_id: z.string(),
  created_by: z.string().nullable(),
  created_at: z.number().int(),
})

export const sdk876OrgGroupAppAssignmentListSchema = z.strictObject({
  object: z.literal('list'),
  data: z.array(sdk876OrgGroupAppAssignmentSchema),
  has_more: z.boolean(),
  total_count: z.number().nullable().optional(),
  url: z.string(),
})

export const sdk876OrgGroupAppAssignParamsSchema = z.strictObject({
  app_id: z.string().min(1),
  app_role_id: z.string().min(1),
})

export const sdk876DeletedOrgGroupAppAssignmentSchema = z.strictObject({
  object: z.literal('org_group_app_assignment'),
  id: z.string(),
  deleted: z.literal(true),
})

export const sdk876AppAccessExplainSourceSchema = z.strictObject({
  type: z.enum(['direct', 'group']),
  group_id: z.string().nullable().optional(),
  role_id: z.string(),
  permissions: z.array(z.string()),
})

export const sdk876AppAccessExplainSchema = z.strictObject({
  object: z.literal('app_access_explain'),
  organization_id: z.string(),
  membership_id: z.string(),
  app_id: z.string(),
  entitled: z.boolean(),
  assigned: z.boolean(),
  permissions: z.array(z.string()),
  sources: z.array(sdk876AppAccessExplainSourceSchema),
  denies: z.array(z.string()),
})

export type OrgGroup = z.infer<typeof sdk876OrgGroupSchema>
export type OrgGroupList = z.infer<typeof sdk876OrgGroupListSchema>
export type OrgGroupCreateParams = z.infer<typeof sdk876OrgGroupCreateParamsSchema>
export type OrgGroupUpdateParams = z.infer<typeof sdk876OrgGroupUpdateParamsSchema>
export type DeletedOrgGroup = z.infer<typeof sdk876DeletedOrgGroupSchema>
export type OrgGroupMember = z.infer<typeof sdk876OrgGroupMemberSchema>
export type OrgGroupMemberList = z.infer<typeof sdk876OrgGroupMemberListSchema>
export type OrgGroupMemberAddParams = z.infer<typeof sdk876OrgGroupMemberAddParamsSchema>
export type DeletedOrgGroupMember = z.infer<typeof sdk876DeletedOrgGroupMemberSchema>
export type OrgGroupAppAssignment = z.infer<typeof sdk876OrgGroupAppAssignmentSchema>
export type OrgGroupAppAssignmentList = z.infer<typeof sdk876OrgGroupAppAssignmentListSchema>
export type OrgGroupAppAssignParams = z.infer<typeof sdk876OrgGroupAppAssignParamsSchema>
export type DeletedOrgGroupAppAssignment = z.infer<typeof sdk876DeletedOrgGroupAppAssignmentSchema>
export type AppAccessExplain = z.infer<typeof sdk876AppAccessExplainSchema>
export type AppAccessExplainSource = z.infer<typeof sdk876AppAccessExplainSourceSchema>
