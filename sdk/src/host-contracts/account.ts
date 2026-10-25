/** Projects-owned account boundary. Preserve the hosted provider's existing wire values. */
import { z } from 'zod'
import type { Result } from '../types.js'

export const appMembershipsMeRetrieveParamsProjectionSchema = z.object({
  organizationId: z.string(),
  appId: z.string(),
})

export const appMembershipsMeRetrieveRequestOptions1ProjectionSchema = z.object(
  {
    requestId: z.union([z.undefined(), z.string()]).optional(),
  }
)

export const appMembershipsMeRetrieveDataAppRole1ProjectionSchema = z.object({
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

export const appMembershipsMeRetrieveDataProjectionSchema = z.object({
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
    appMembershipsMeRetrieveDataAppRole1ProjectionSchema,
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
})

export const appMembershipsMeRetrieveArgsSchema = z.tuple([
  appMembershipsMeRetrieveParamsProjectionSchema,
  z.preprocess(
    (value) => (value === null ? undefined : value),
    z
      .union([
        z.undefined(),
        appMembershipsMeRetrieveRequestOptions1ProjectionSchema,
      ])
      .optional()
  ),
])

export const appMembershipsMeRetrieveDataSchema =
  appMembershipsMeRetrieveDataProjectionSchema

export type AccountOperations = {
  appMemberships: {
    me: {
      retrieve: (
        ...args: z.output<typeof appMembershipsMeRetrieveArgsSchema>
      ) => Promise<Result<z.output<typeof appMembershipsMeRetrieveDataSchema>>>
    }
  }
}
