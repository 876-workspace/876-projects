/** Projects-owned workspace boundary. Preserve the hosted provider's existing wire values. */
import { z } from 'zod'
import type { Result } from '../types.js'

export const membersListRequestOptions1ProjectionSchema = z.object({
  requestId: z.union([z.undefined(), z.string()]).optional(),
})

export const membersListDataDataItemProjectionSchema = z.object({
  object: z.literal('organization_member'),
  id: z.string(),
  user_id: z.string(),
  role: z.string(),
  role_id: z.union([z.null(), z.string()]),
  position: z.union([z.null(), z.string()]),
  status: z.string(),
  first_name: z.union([z.null(), z.string()]),
  last_name: z.union([z.null(), z.string()]),
  email: z.union([z.null(), z.string()]),
  avatar: z.union([z.null(), z.string()]),
  created_at: z.number(),
})

export const membersListDataProjectionSchema = z.object({
  object: z.literal('list'),
  data: z.array(membersListDataDataItemProjectionSchema),
  has_more: z.boolean(),
  url: z.string(),
  total_count: z.union([z.undefined(), z.null(), z.number()]).optional(),
})

export const membersListArgsSchema = z.tuple([
  z.string(),
  z.preprocess(
    (value) => (value === null ? undefined : value),
    z
      .union([z.undefined(), membersListRequestOptions1ProjectionSchema])
      .optional()
  ),
])

export const membersListDataSchema = membersListDataProjectionSchema

export const membersRetrieveMeDataProjectionSchema = z.object({
  object: z.literal('organization_member'),
  id: z.string(),
  user_id: z.string(),
  role: z.string(),
  role_id: z.union([z.null(), z.string()]),
  position: z.union([z.null(), z.string()]),
  status: z.string(),
  first_name: z.union([z.null(), z.string()]),
  last_name: z.union([z.null(), z.string()]),
  email: z.union([z.null(), z.string()]),
  avatar: z.union([z.null(), z.string()]),
  created_at: z.number(),
  permissions: z.array(z.string()),
})

export const membersRetrieveMeArgsSchema = z.tuple([
  z.string(),
  z.preprocess(
    (value) => (value === null ? undefined : value),
    z
      .union([z.undefined(), membersListRequestOptions1ProjectionSchema])
      .optional()
  ),
])

export const membersRetrieveMeDataSchema = membersRetrieveMeDataProjectionSchema

export const membersUpdateParamsProjectionSchema = z.object({
  role: z.string().trim().min(1).max(64),
})

export const membersUpdateArgsSchema = z.tuple([
  z.string(),
  z.string(),
  membersUpdateParamsProjectionSchema,
  z.preprocess(
    (value) => (value === null ? undefined : value),
    z
      .union([z.undefined(), membersListRequestOptions1ProjectionSchema])
      .optional()
  ),
])

export const membersUpdateDataSchema = membersListDataDataItemProjectionSchema

export const membersDeleteDataProjectionSchema = z.object({
  object: z.literal('organization_member'),
  id: z.string(),
  deleted: z.literal(true),
})

export const membersDeleteArgsSchema = z.tuple([
  z.string(),
  z.string(),
  z.preprocess(
    (value) => (value === null ? undefined : value),
    z
      .union([z.undefined(), membersListRequestOptions1ProjectionSchema])
      .optional()
  ),
])

export const membersDeleteDataSchema = membersDeleteDataProjectionSchema

export const inviteTokenDataProjectionSchema = z.object({
  object: z.literal('invite_token'),
  id: z.string(),
  organization_id: z.string(),
  email: z.string(),
  role: z.string(),
  token: z.union([z.undefined(), z.null(), z.string()]).optional(),
  url: z.union([z.undefined(), z.null(), z.string()]).optional(),
  status: z.string(),
  expires_at: z.number(),
  source_app_id: z.union([z.null(), z.string()]),
  created_at: z.number(),
})

export const invitesListDataProjectionSchema = z.object({
  object: z.literal('list'),
  data: z.array(inviteTokenDataProjectionSchema),
  has_more: z.boolean(),
  url: z.string(),
  total_count: z.union([z.undefined(), z.null(), z.number()]).optional(),
})

export const invitesListArgsSchema = z.tuple([
  z.string(),
  z.preprocess(
    (value) => (value === null ? undefined : value),
    z
      .union([z.undefined(), membersListRequestOptions1ProjectionSchema])
      .optional()
  ),
])

export const invitesListDataSchema = invitesListDataProjectionSchema

export const invitesCreateParamsProjectionSchema = z.object({
  email: z.email(),
  role: z.union([z.undefined(), z.string().trim().min(1)]).optional(),
  source_app_id: z.union([z.undefined(), z.string().trim().min(1)]).optional(),
  source_app_slug: z
    .union([z.undefined(), z.string().trim().min(1)])
    .optional(),
})

export const invitesCreateArgsSchema = z.tuple([
  z.string(),
  invitesCreateParamsProjectionSchema,
  z.preprocess(
    (value) => (value === null ? undefined : value),
    z
      .union([z.undefined(), membersListRequestOptions1ProjectionSchema])
      .optional()
  ),
])

export const invitesCreateDataSchema = inviteTokenDataProjectionSchema

export const invitesRevokeArgsSchema = z.tuple([
  z.string(),
  z.string(),
  z.preprocess(
    (value) => (value === null ? undefined : value),
    z
      .union([z.undefined(), membersListRequestOptions1ProjectionSchema])
      .optional()
  ),
])

export const invitesRevokeDataSchema = inviteTokenDataProjectionSchema

export const inviteLinkDataProjectionSchema = z.object({
  object: z.literal('invite_link'),
  invite_id: z.string(),
  email: z.string(),
  url: z.string(),
  expires_at: z.number(),
})

export const invitesLinkArgsSchema = z.tuple([
  z.string(),
  z.string(),
  z.preprocess(
    (value) => (value === null ? undefined : value),
    z
      .union([z.undefined(), membersListRequestOptions1ProjectionSchema])
      .optional()
  ),
])

export const invitesLinkDataSchema = inviteLinkDataProjectionSchema

export const appMembershipsListForMemberDataDataItemAppRole1ProjectionSchema =
  z.object({
    object: z.literal('app_role'),
    id: z.string(),
    app_id: z.string(),
    organization_id: z.union([z.null(), z.string()]),
    key: z.string(),
    name: z.string(),
    description: z.union([z.null(), z.string()]),
    permissions: z.array(z.string()),
    is_system: z.boolean(),
    is_default: z.boolean(),
    template_key: z.union([z.null(), z.string()]),
    position: z.number(),
    members_count: z.union([z.null(), z.number()]),
    created_at: z.number(),
    updated_at: z.number(),
  })

export const recordProjectionSchema = z.record(z.string(), z.unknown())

export const appMembershipsListForMemberDataDataItemProjectionSchema = z.object(
  {
    object: z.literal('app_membership'),
    id: z.string(),
    organization_id: z.string(),
    user_id: z.string(),
    membership_id: z.string(),
    app_id: z.string(),
    app_slug: z.string(),
    app_name: z.string(),
    status: z.string(),
    assigned: z.boolean(),
    entitled: z.boolean(),
    app_role: z.union([
      z.null(),
      appMembershipsListForMemberDataDataItemAppRole1ProjectionSchema,
    ]),
    permission_grants: z.array(z.string()),
    permission_denies: z.array(z.string()),
    effective_permissions: z.array(z.string()),
    title: z.union([z.null(), z.string()]),
    attributes: z.union([z.null(), recordProjectionSchema]),
    assigned_by: z.union([z.null(), z.string()]),
    assigned_at: z.union([z.null(), z.number()]),
    last_access_at: z.union([z.null(), z.number()]),
    revoked_at: z.union([z.null(), z.number()]),
    created_at: z.union([z.null(), z.number()]),
    updated_at: z.union([z.null(), z.number()]),
    entitled_modules: z.union([z.undefined(), z.array(z.string())]).optional(),
  }
)

export const appMembershipsListForMemberDataProjectionSchema = z.object({
  object: z.literal('list'),
  data: z.array(appMembershipsListForMemberDataDataItemProjectionSchema),
  has_more: z.boolean(),
  url: z.string(),
  total_count: z.union([z.undefined(), z.null(), z.number()]).optional(),
})

export const appMembershipsListForMemberArgsSchema = z.tuple([
  z.string(),
  z.string(),
  z.preprocess(
    (value) => (value === null ? undefined : value),
    z
      .union([z.undefined(), membersListRequestOptions1ProjectionSchema])
      .optional()
  ),
])

export const appMembershipsListForMemberDataSchema =
  appMembershipsListForMemberDataProjectionSchema

export const appMembershipsCreateParamsProjectionSchema = z.object({
  user_id: z.union([z.undefined(), z.string()]).optional(),
  membership_id: z.union([z.undefined(), z.string()]).optional(),
  app_id: z.union([z.undefined(), z.string()]).optional(),
  app_slug: z.union([z.undefined(), z.string()]).optional(),
  app_role_id: z.union([z.undefined(), z.string()]).optional(),
  permission_grants: z.union([z.undefined(), z.array(z.string())]).optional(),
  permission_denies: z.union([z.undefined(), z.array(z.string())]).optional(),
  title: z.union([z.undefined(), z.null(), z.string()]).optional(),
  attributes: z
    .union([z.undefined(), z.null(), recordProjectionSchema])
    .optional(),
  status: z.union([z.undefined(), z.string()]).optional(),
})

export const appMembershipsCreateArgsSchema = z.tuple([
  z.string(),
  appMembershipsCreateParamsProjectionSchema,
  z.preprocess(
    (value) => (value === null ? undefined : value),
    z
      .union([z.undefined(), membersListRequestOptions1ProjectionSchema])
      .optional()
  ),
])

export const appMembershipsCreateDataSchema =
  appMembershipsListForMemberDataDataItemProjectionSchema

export const appMembershipsUpdateParamsProjectionSchema = z.object({
  app_role_id: z.union([z.undefined(), z.null(), z.string()]).optional(),
  permission_grants: z.union([z.undefined(), z.array(z.string())]).optional(),
  permission_denies: z.union([z.undefined(), z.array(z.string())]).optional(),
  title: z.union([z.undefined(), z.null(), z.string()]).optional(),
  attributes: z
    .union([z.undefined(), z.null(), recordProjectionSchema])
    .optional(),
  status: z.union([z.undefined(), z.string()]).optional(),
})

export const appMembershipsUpdateArgsSchema = z.tuple([
  z.string(),
  z.string(),
  appMembershipsUpdateParamsProjectionSchema,
  z.preprocess(
    (value) => (value === null ? undefined : value),
    z
      .union([z.undefined(), membersListRequestOptions1ProjectionSchema])
      .optional()
  ),
])

export const appMembershipsUpdateDataSchema =
  appMembershipsListForMemberDataDataItemProjectionSchema

export const appMembershipsDeleteDataProjectionSchema = z.object({
  object: z.literal('app_membership'),
  id: z.string(),
  deleted: z.literal(true),
})

export const appMembershipsDeleteArgsSchema = z.tuple([
  z.string(),
  z.string(),
  z.preprocess(
    (value) => (value === null ? undefined : value),
    z
      .union([z.undefined(), membersListRequestOptions1ProjectionSchema])
      .optional()
  ),
])

export const appMembershipsDeleteDataSchema =
  appMembershipsDeleteDataProjectionSchema

export const orgAppRolesListDataProjectionSchema = z.object({
  object: z.literal('list'),
  data: z.array(
    appMembershipsListForMemberDataDataItemAppRole1ProjectionSchema
  ),
  has_more: z.boolean(),
  url: z.string(),
  total_count: z.union([z.undefined(), z.null(), z.number()]).optional(),
})

export const orgAppRolesListArgsSchema = z.tuple([
  z.string(),
  z.string(),
  z.preprocess(
    (value) => (value === null ? undefined : value),
    z
      .union([z.undefined(), membersListRequestOptions1ProjectionSchema])
      .optional()
  ),
])

export const orgAppRolesListDataSchema = orgAppRolesListDataProjectionSchema

export const employeesListDataDataItemProjectionSchema = z.object({
  object: z.literal('employee_profile'),
  id: z.string(),
  membership_id: z.string(),
  organization_id: z.string(),
  user_id: z.union([z.null(), z.string()]),
  employee_number: z.union([z.null(), z.string()]),
  job_title: z.union([z.null(), z.string()]),
  department_id: z.union([z.null(), z.string()]),
  location_id: z.union([z.null(), z.string()]),
  position_id: z.union([z.null(), z.string()]),
  manager_membership_id: z.union([z.null(), z.string()]),
  employment_type: z.union([
    z.null(),
    z.literal('other'),
    z.literal('full-time'),
    z.literal('part-time'),
    z.literal('contractor'),
    z.literal('temporary'),
    z.literal('intern'),
    z.literal('seasonal'),
  ]),
  employment_status: z.string(),
  managed_by: z.union([z.literal('enterprise'), z.literal('hr')]),
  hr_worker_id: z.union([z.null(), z.string()]),
  source_system: z.union([z.null(), z.string()]),
  source_revision: z.union([z.null(), z.number()]),
  source_updated_at: z.union([z.null(), z.number()]),
  managed_by_changed_at: z.union([z.null(), z.number()]),
  work_location_text: z.union([z.null(), z.string()]),
  division: z.union([z.null(), z.string()]),
  cost_center: z.union([z.null(), z.string()]),
  work_email: z.union([z.null(), z.string()]),
  work_phone: z.union([z.null(), z.string()]),
  start_date: z.union([z.null(), z.number()]),
  end_date: z.union([z.null(), z.number()]),
  metadata: z.union([z.null(), recordProjectionSchema]),
  deleted_at: z.union([z.null(), z.number()]),
  deleted_by: z.union([z.null(), z.string()]),
  deletion_reason: z.union([z.null(), z.string()]),
  created_at: z.number(),
  updated_at: z.number(),
})

export const employeesListDataProjectionSchema = z.object({
  object: z.literal('list'),
  data: z.array(employeesListDataDataItemProjectionSchema),
  has_more: z.boolean(),
  url: z.string(),
  total_count: z.union([z.undefined(), z.null(), z.number()]).optional(),
})

export const employeesListArgsSchema = z.tuple([
  z.string(),
  z.preprocess(
    (value) => (value === null ? undefined : value),
    z
      .union([z.undefined(), membersListRequestOptions1ProjectionSchema])
      .optional()
  ),
])

export const employeesListDataSchema = employeesListDataProjectionSchema

export const groupsListParamsProjectionSchema = z.object({
  status: z
    .union([z.undefined(), z.literal('archived'), z.literal('active')])
    .optional(),
})

export const groupsListDataDataItemProjectionSchema = z.object({
  object: z.literal('org_group'),
  id: z.string(),
  organization_id: z.string(),
  name: z.string(),
  description: z.union([z.null(), z.string()]),
  status: z.string(),
  deleted_at: z.union([z.null(), z.number()]),
  deleted_by: z.union([z.null(), z.string()]),
  deletion_reason: z.union([z.null(), z.string()]),
  created_at: z.number(),
  updated_at: z.number(),
})

export const groupsListDataProjectionSchema = z.object({
  object: z.literal('list'),
  data: z.array(groupsListDataDataItemProjectionSchema),
  has_more: z.boolean(),
  url: z.string(),
  total_count: z.union([z.undefined(), z.null(), z.number()]).optional(),
})

export const groupsListArgsSchema = z.tuple([
  z.string(),
  z.preprocess(
    (value) => (value === null ? undefined : value),
    groupsListParamsProjectionSchema.optional()
  ),
  z.preprocess(
    (value) => (value === null ? undefined : value),
    z
      .union([z.undefined(), membersListRequestOptions1ProjectionSchema])
      .optional()
  ),
])

export const groupsListDataSchema = groupsListDataProjectionSchema

export type WorkspaceOperations = {
  members: {
    list: (
      ...args: z.output<typeof membersListArgsSchema>
    ) => Promise<Result<z.output<typeof membersListDataSchema>>>
    retrieveMe: (
      ...args: z.output<typeof membersRetrieveMeArgsSchema>
    ) => Promise<Result<z.output<typeof membersRetrieveMeDataSchema>>>
    update: (
      ...args: z.output<typeof membersUpdateArgsSchema>
    ) => Promise<Result<z.output<typeof membersUpdateDataSchema>>>
    delete: (
      ...args: z.output<typeof membersDeleteArgsSchema>
    ) => Promise<Result<z.output<typeof membersDeleteDataSchema>>>
  }
  invites: {
    list: (
      ...args: z.output<typeof invitesListArgsSchema>
    ) => Promise<Result<z.output<typeof invitesListDataSchema>>>
    create: (
      ...args: z.output<typeof invitesCreateArgsSchema>
    ) => Promise<Result<z.output<typeof invitesCreateDataSchema>>>
    revoke: (
      ...args: z.output<typeof invitesRevokeArgsSchema>
    ) => Promise<Result<z.output<typeof invitesRevokeDataSchema>>>
    link?: (
      ...args: z.output<typeof invitesLinkArgsSchema>
    ) => Promise<Result<z.output<typeof invitesLinkDataSchema>>>
  }
  appMemberships: {
    listForMember: (
      ...args: z.output<typeof appMembershipsListForMemberArgsSchema>
    ) => Promise<Result<z.output<typeof appMembershipsListForMemberDataSchema>>>
    create: (
      ...args: z.output<typeof appMembershipsCreateArgsSchema>
    ) => Promise<Result<z.output<typeof appMembershipsCreateDataSchema>>>
    update: (
      ...args: z.output<typeof appMembershipsUpdateArgsSchema>
    ) => Promise<Result<z.output<typeof appMembershipsUpdateDataSchema>>>
    delete: (
      ...args: z.output<typeof appMembershipsDeleteArgsSchema>
    ) => Promise<Result<z.output<typeof appMembershipsDeleteDataSchema>>>
  }
  orgAppRoles: {
    list: (
      ...args: z.output<typeof orgAppRolesListArgsSchema>
    ) => Promise<Result<z.output<typeof orgAppRolesListDataSchema>>>
  }
  employees: {
    list: (
      ...args: z.output<typeof employeesListArgsSchema>
    ) => Promise<Result<z.output<typeof employeesListDataSchema>>>
  }
  groups: {
    list: (
      ...args: z.output<typeof groupsListArgsSchema>
    ) => Promise<Result<z.output<typeof groupsListDataSchema>>>
  }
}
