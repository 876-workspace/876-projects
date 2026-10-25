/**
 * Platform API client factory for Core's operator plane.
 *
 * Composes the internal-key-tier resource modules over one shared runtime.
 * Product administration (billing, storage, widgets, couriers) is composed
 * by their own bounded clients; this package exposes only Core/platform
 * resources. The historical `create876AdminClient` export remains for
 * compatibility while callers migrate to the bounded platform client.
 */

import { buildAdminRuntime } from './runtime.js'
import { createAdminAccessPoliciesResource } from './resources/access-policies.js'
import { createAdminAddressesResource } from './resources/addresses.js'
import { createAdminAppAccessResource } from './resources/app-access.js'
import { createAdminApiKeysResource } from './resources/api-keys.js'
import { createAdminAppsResource } from './resources/apps.js'
import { createAdminAuditEventsResource } from './resources/audit-events.js'
import { createAdminAuthResource } from './resources/auth.js'
import { createAdminAuthAttemptsResource } from './resources/auth-attempts.js'
import { createAdminDevicesResource } from './resources/devices.js'
import { createAdminFeaturesResource } from './resources/features.js'
import { createAdminGeoResource } from './resources/geo.js'
import { createAdminGroupsResource } from './resources/groups.js'
import { createAdminMembershipsResource } from './resources/memberships.js'
import { createAdminModulesResource } from './resources/modules.js'
import { createAdminOnboardingResource } from './resources/onboarding.js'
import { createAdminOrgsResource } from './resources/orgs.js'
import { createAdminPricesResource } from './resources/prices.js'
import { createAdminProductsResource } from './resources/products.js'
import { createAdminProvisioningResource } from './resources/provisioning.js'
import { createAdminProvisioningSetupResourcesResource } from './resources/provisioning-setup-resources.js'
import { createAdminReservedUsernamesResource } from './resources/reserved-usernames.js'
import { createAdminSessionsResource } from './resources/sessions.js'
import { createAdminUsersResource } from './resources/users.js'
import { createAdminBillingAccountsResource } from './resources/billing-accounts.js'
import { createAdminCommunicationsResource } from './resources/communications.js'
import { createAdminSubscriptionsResource } from './resources/subscriptions.js'
import type { AdminPlatformClientOptions } from './types.js'

export type Admin876ClientOptions = AdminPlatformClientOptions

export function create876AdminClient(options: Admin876ClientOptions) {
  const runtime = buildAdminRuntime(options)
  const appAccess = createAdminAppAccessResource(runtime)
  const { identifications, ...users } = createAdminUsersResource(runtime)
  const {
    features: appFeatures,
    subscriptions: appSubscriptions,
    ...apps
  } = createAdminAppsResource(runtime)
  const { orgs: organizationFeatures, ...features } =
    createAdminFeaturesResource(runtime)
  const {
    locations,
    contacts,
    departments,
    positions,
    employees,
    subscriptions: organizationSubscriptions,
    permissions,
    roles,
    members: organizationMembers,
    appAssignments,
    listMemberships: _listMemberships,
    createMembership: _createMembership,
    listInvites,
    createInvite,
    revokeInvite,
    ...organizations
  } = createAdminOrgsResource(runtime)
  const subscriptions = createAdminSubscriptionsResource(runtime)
  const communications = createAdminCommunicationsResource(runtime)
  const provisioning = createAdminProvisioningResource(runtime)

  return {
    auditEvents: createAdminAuditEventsResource(runtime),
    messages: communications.messages,
    calls: communications.calls,
    phoneLookups: communications.phoneLookups,
    users,
    identifications,
    auth: createAdminAuthResource(runtime),
    authAttempts: createAdminAuthAttemptsResource(runtime),
    devices: createAdminDevicesResource(runtime),
    sessions: createAdminSessionsResource(runtime),
    apps,
    appFeatures,
    appSubscriptions,
    appPermissions: appAccess.appPermissions,
    appRoles: appAccess.appRoles,
    orgAppRoles: appAccess.orgAppRoles,
    appMemberships: appAccess.appMemberships,
    appAccess: appAccess.appAccess,
    groups: createAdminGroupsResource(runtime).groups,
    accessPolicies: createAdminAccessPoliciesResource(runtime).accessPolicies,
    features,
    geo: createAdminGeoResource(runtime),
    organizationFeatures,
    apiKeys: createAdminApiKeysResource(runtime),
    organizations: {
      ...organizations,
      // Organization-scoped entitlement: org -> app access relationship (GET /organizations/{id}/apps)
      // Distinct from top-level billing subscriptions (GET /billing/subscriptions) which are platform billing records by subscription ID.
      subscriptions: organizationSubscriptions,
    },
    locations,
    contacts,
    departments,
    positions,
    employees,
    permissions,
    roles,
    organizationMembers,
    appAssignments,
    invites: {
      list: listInvites,
      create: createInvite,
      revoke: revokeInvite,
    },
    prices: createAdminPricesResource(runtime),
    products: createAdminProductsResource(runtime),
    onboarding: createAdminOnboardingResource(runtime),
    provisioning: {
      ...provisioning,
      resources: createAdminProvisioningSetupResourcesResource(runtime),
    },
    memberships: createAdminMembershipsResource(runtime),
    modules: createAdminModulesResource(runtime),
    addresses: createAdminAddressesResource(runtime),
    reservedUsernames: createAdminReservedUsernamesResource(runtime),
    billingAccounts: createAdminBillingAccountsResource(runtime),
    subscriptions,
  }
}

export type Admin876Client = ReturnType<typeof create876AdminClient>
