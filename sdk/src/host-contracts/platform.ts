/** Projects-owned platform boundary. Preserve the hosted provider's existing wire values. */
import { z } from 'zod'
import type { Result } from '../types.js'

export const usersRetrieveParams0ProjectionSchema = z.object({
  id: z.string(),
  workosId: z.undefined().optional(),
})

export const usersRetrieveParams1ProjectionSchema = z.object({
  workosId: z.string(),
  id: z.undefined().optional(),
})

export const platformUserProjectionSchema = z.object({
  id: z.string(),
  workos_user_id: z.string(),
  email: z.string(),
  first_name: z.union([z.null(), z.string()]),
  last_name: z.union([z.null(), z.string()]),
  avatar: z.union([z.null(), z.string()]),
  avatar_file_id: z.union([z.null(), z.string()]),
  role: z.union([z.null(), z.string()]).default(null),
  permissions: z.union([z.null(), z.array(z.string())]).default(null),
  status: z.union([z.null(), z.string()]),
  banned: z.union([z.null(), z.literal(false), z.literal(true)]),
})

export const usersRetrieveArgsSchema = z.tuple([
  z.union([
    usersRetrieveParams0ProjectionSchema,
    usersRetrieveParams1ProjectionSchema,
  ]),
])

export const usersRetrieveDataSchema = platformUserProjectionSchema

export const membershipsListRoutingParamsProjectionSchema = z.object({
  userId: z.string(),
  orgSlug: z.union([z.undefined(), z.string()]).optional(),
  status: z.union([z.undefined(), z.string()]).optional(),
})

export const membershipsListRoutingDataDataItemOrganizationProjectionSchema =
  z.object({
    id: z.string(),
    name: z.union([z.null(), z.string()]),
    slug: z.string(),
    status: z.string(),
    logo_url: z.union([z.null(), z.string()]),
  })

export const platformRoutingMembershipProjectionSchema = z.object({
  id: z.string(),
  role: z.string(),
  status: z.string(),
  permissions: z.array(z.string()),
  organization: membershipsListRoutingDataDataItemOrganizationProjectionSchema,
})

export const membershipsListRoutingDataProjectionSchema = z.object({
  data: z.array(platformRoutingMembershipProjectionSchema),
})

export const membershipsListRoutingArgsSchema = z.tuple([
  membershipsListRoutingParamsProjectionSchema,
])

export const membershipsListRoutingDataSchema =
  membershipsListRoutingDataProjectionSchema

export const subscriptionsRetrieveParams0ProjectionSchema = z.object({
  organizationId: z.string(),
  appId: z.string(),
})

export const subscriptionsRetrieveParams1ProjectionSchema = z.object({
  organizationId: z.string(),
  appSlug: z.string(),
})

export const subscriptionsRetrieveDataItemsItemProjectionSchema = z.object({
  id: z.string(),
  price_id: z.string(),
  product_id: z.union([z.null(), z.string()]),
  product_name: z.union([z.undefined(), z.null(), z.string()]).optional(),
  quantity: z.number(),
})

export const platformSubscriptionProjectionSchema = z.object({
  object: z.literal('subscription'),
  id: z.string(),
  organization_id: z.string(),
  app_id: z.string(),
  app_slug: z.union([z.null(), z.string()]),
  app_name: z.union([z.null(), z.string()]),
  status: z.string(),
  items: z.array(subscriptionsRetrieveDataItemsItemProjectionSchema),
  created_at: z.number(),
  updated_at: z.number(),
})

export const subscriptionsRetrieveArgsSchema = z.tuple([
  z.union([
    subscriptionsRetrieveParams0ProjectionSchema,
    subscriptionsRetrieveParams1ProjectionSchema,
  ]),
])

export const subscriptionsRetrieveDataSchema =
  platformSubscriptionProjectionSchema

export const subscriptionsCreateParamsProjectionSchema = z.object({
  appId: z.union([z.undefined(), z.string()]).optional(),
  appSlug: z.union([z.undefined(), z.string()]).optional(),
  priceId: z.union([z.undefined(), z.string()]).optional(),
  requireFinance: z.union([z.undefined(), z.literal('embedded')]).optional(),
})

export const subscriptionsCreateArgsSchema = z.tuple([
  z.string(),
  subscriptionsCreateParamsProjectionSchema,
])

export const subscriptionsCreateDataSchema =
  platformSubscriptionProjectionSchema

export const organizationsCreateParamsProjectionSchema = z.object({
  creatorUserId: z.string(),
  name: z.string(),
  slug: z.union([z.undefined(), z.string()]).optional(),
  currencyCode: z.union([z.undefined(), z.string()]).optional(),
  language: z.union([z.undefined(), z.string()]).optional(),
})

export const platformOrganizationProjectionSchema = z.object({
  object: z.literal('organization'),
  id: z.string(),
  name: z.union([z.null(), z.string()]),
  slug: z.string(),
  status: z.string(),
  logo_file_id: z.union([z.null(), z.string()]),
  logo_url: z.union([z.null(), z.string()]),
  timezone: z.union([z.null(), z.string()]),
  language: z.union([z.null(), z.string()]),
  address_line1: z.union([z.null(), z.string()]),
  address_line2: z.union([z.null(), z.string()]),
  city: z.union([z.null(), z.string()]),
  primary_email: z.union([z.null(), z.string()]),
  primary_phone: z.union([z.null(), z.string()]),
  country_code: z.union([z.null(), z.string()]),
  currency_code: z.union([z.null(), z.string()]),
  created_at: z.number(),
  updated_at: z.number(),
})

export const organizationsCreateArgsSchema = z.tuple([
  organizationsCreateParamsProjectionSchema,
])

export const organizationsCreateDataSchema =
  platformOrganizationProjectionSchema

export const provisioningPropertyProjectionSchema = z.object({
  object: z.literal('provisioning_property'),
  id: z.string(),
  key: z.string(),
  value_type: z.union([
    z.literal('string'),
    z.literal('boolean'),
    z.literal('integer'),
    z.literal('decimal'),
    z.literal('reference'),
  ]),
  string_value: z.union([z.null(), z.string()]),
  integer_value: z.union([z.null(), z.string()]),
  decimal_value: z.union([z.null(), z.string()]),
  boolean_value: z.union([z.null(), z.literal(false), z.literal(true)]),
  reference_namespace: z.union([z.null(), z.string()]),
  reference_key: z.union([z.null(), z.string()]),
})

export const provisioningResourceProjectionSchema = z.object({
  object: z.literal('provisioning_resource'),
  id: z.string(),
  resource_type: z.string(),
  key: z.string(),
  position: z.number(),
  properties: z.array(provisioningPropertyProjectionSchema),
})

export const provisioningStepProjectionSchema = z.object({
  object: z.literal('provisioning_step'),
  id: z.string(),
  key: z.string(),
  description: z.string(),
  position: z.number(),
})

export const provisioningManifestRevisionProjectionSchema = z.object({
  object: z.literal('provisioning_manifest_revision'),
  id: z.string(),
  manifest_id: z.string(),
  manifest_version: z.literal(1),
  revision: z.number(),
  status: z.union([
    z.literal('draft'),
    z.literal('published'),
    z.literal('archived'),
  ]),
  reconciliation: z.literal('create_missing'),
  preserve_tenant_overrides: z.boolean(),
  finance_dependency: z.union([z.literal('embedded'), z.literal('none')]),
  finance_scopes: z.array(z.string()),
  resources: z.array(provisioningResourceProjectionSchema),
  steps: z.array(provisioningStepProjectionSchema),
  published_at: z.union([z.null(), z.number()]),
  created_at: z.number(),
  updated_at: z.number(),
})

export const provisioningRetrievePublishedArgsSchema = z.tuple([
  z.union([
    z.literal('organization'),
    z.literal('finance'),
    z.literal('application'),
  ]),
  z.string(),
])

export const provisioningRetrievePublishedDataSchema =
  provisioningManifestRevisionProjectionSchema

export const featuresEvaluateParamsProjectionSchema = z.object({
  userId: z.union([z.undefined(), z.string()]).optional(),
  visitorId: z.union([z.undefined(), z.string()]).optional(),
  organizationId: z.union([z.undefined(), z.string()]).optional(),
  appId: z.union([z.undefined(), z.string()]).optional(),
  appSlug: z.union([z.undefined(), z.string()]).optional(),
  includeGlobal: z
    .union([z.undefined(), z.literal(false), z.literal(true)])
    .optional(),
})

export const platformFeatureProjectionSchema = z.object({
  id: z.string(),
  slug: z.string(),
  enabled: z.boolean(),
})

export const platformListProjectionSchema = z.object({
  object: z.literal('list'),
  data: z.array(platformFeatureProjectionSchema),
  has_more: z.boolean(),
  url: z.string(),
  total_count: z.union([z.null(), z.number()]),
})

export const featuresEvaluateArgsSchema = z.tuple([
  featuresEvaluateParamsProjectionSchema,
])

export const featuresEvaluateDataSchema = platformListProjectionSchema

export const featuresEvaluateDetailsParamsProjectionSchema = z.object({
  userId: z.union([z.undefined(), z.string()]).optional(),
  visitorId: z.union([z.undefined(), z.string()]).optional(),
  organizationId: z.union([z.undefined(), z.string()]).optional(),
  appId: z.union([z.undefined(), z.string()]).optional(),
  appSlug: z.union([z.undefined(), z.string()]).optional(),
  includeGlobal: z
    .union([z.undefined(), z.literal(false), z.literal(true)])
    .optional(),
})

export const platformFeatureEvaluationDecisionProjectionSchema = z.object({
  object: z.literal('feature_evaluation'),
  feature: platformFeatureProjectionSchema,
  rollout_source: z
    .union([z.undefined(), z.literal('posthog'), z.literal('local')])
    .optional(),
  global_enabled: z.boolean(),
  parent_enabled: z.boolean(),
  module_gated: z.boolean(),
  module_entitled: z.boolean(),
  organization_override: z.union([z.null(), z.literal(false), z.literal(true)]),
  user_override: z.union([z.null(), z.literal(false), z.literal(true)]),
  enabled: z.boolean(),
  variant: z.union([z.undefined(), z.null(), z.string()]).optional(),
  payload: z.unknown().optional(),
})

export const featuresEvaluateDetailsDataProjectionSchema = z.object({
  object: z.literal('list'),
  data: z.array(platformFeatureEvaluationDecisionProjectionSchema),
  has_more: z.boolean(),
  url: z.string(),
  total_count: z.union([z.null(), z.number()]),
})

export const featuresEvaluateDetailsArgsSchema = z.tuple([
  featuresEvaluateDetailsParamsProjectionSchema,
])

export const featuresEvaluateDetailsDataSchema =
  featuresEvaluateDetailsDataProjectionSchema

export type PlatformOperations = {
  users: {
    retrieve: (
      ...args: z.output<typeof usersRetrieveArgsSchema>
    ) => Promise<Result<z.output<typeof usersRetrieveDataSchema>>>
  }
  memberships: {
    listRouting: (
      ...args: z.output<typeof membershipsListRoutingArgsSchema>
    ) => Promise<Result<z.output<typeof membershipsListRoutingDataSchema>>>
  }
  subscriptions: {
    retrieve: (
      ...args: z.output<typeof subscriptionsRetrieveArgsSchema>
    ) => Promise<Result<z.output<typeof subscriptionsRetrieveDataSchema>>>
    create: (
      ...args: z.output<typeof subscriptionsCreateArgsSchema>
    ) => Promise<Result<z.output<typeof subscriptionsCreateDataSchema>>>
  }
  organizations: {
    create: (
      ...args: z.output<typeof organizationsCreateArgsSchema>
    ) => Promise<Result<z.output<typeof organizationsCreateDataSchema>>>
  }
  provisioning: {
    retrievePublished: (
      ...args: z.output<typeof provisioningRetrievePublishedArgsSchema>
    ) => Promise<
      Result<z.output<typeof provisioningRetrievePublishedDataSchema>>
    >
  }
  features: {
    evaluate: (
      ...args: z.output<typeof featuresEvaluateArgsSchema>
    ) => Promise<Result<z.output<typeof featuresEvaluateDataSchema>>>
    evaluateDetails: (
      ...args: z.output<typeof featuresEvaluateDetailsArgsSchema>
    ) => Promise<Result<z.output<typeof featuresEvaluateDetailsDataSchema>>>
  }
}
