import {
  create876CoreSessionClient,
  type CoreSessionClientOptions,
} from '../account/internal.js'

type CoreSession = ReturnType<typeof create876CoreSessionClient>

/** Organization/B2B projection of the Core API at signed-in session/app-key authority. */
export type WorkspaceSessionClient = {
  organizations: CoreSession['organizations']
  memberships: CoreSession['memberships']
  locations: CoreSession['locations']
  contacts: CoreSession['contacts']
  departments: CoreSession['departments']
  positions: CoreSession['positions']
  employees: CoreSession['employees']
  employeeNumberPolicy: CoreSession['employeeNumberPolicy']
  permissions: CoreSession['permissions']
  roles: CoreSession['roles']
  members: CoreSession['organizationMembers']
  appAssignments: CoreSession['appAssignments']
  /**
   * Organization-scoped app memberships, matching the operator projection's
   * shape so the same call reads identically at either authority. A member's
   * own access stays on the Account root as `$876.appMemberships.me`.
   */
  appMemberships: CoreSession['orgAppMemberships']
  /** App roles assignable in this organization, for the role picker. */
  orgAppRoles: CoreSession['orgAppRoles']
  /** Permission catalog for an app in the active organization. */
  orgAppPermissions: CoreSession['orgAppPermissions']
  /** Effective app permission reads, including the per-member explain view. */
  appAccess: CoreSession['appAccess']
  /** Enterprise groups — IAM objects conferring app access by assignment. */
  groups: CoreSession['groups']
  /** Organization access policies — automation that keeps group membership in sync. */
  accessPolicies: CoreSession['accessPolicies']
  apps: CoreSession['apps']
  invites: CoreSession['invites']
  entitlements: CoreSession['subscriptions']
  entitlementPlans: CoreSession['products']
  features: CoreSession['features']
}

/** Organization/B2B projection of the Core API at signed-in session/app-key authority. */
export function create876WorkspaceSessionClient(
  options: CoreSessionClientOptions = {}
): WorkspaceSessionClient {
  const core = create876CoreSessionClient(options)

  return {
    organizations: core.organizations,
    memberships: core.memberships,
    locations: core.locations,
    contacts: core.contacts,
    departments: core.departments,
    positions: core.positions,
    employees: core.employees,
    employeeNumberPolicy: core.employeeNumberPolicy,
    permissions: core.permissions,
    roles: core.roles,
    members: core.organizationMembers,
    appAssignments: core.appAssignments,
    appMemberships: core.orgAppMemberships,
    orgAppRoles: core.orgAppRoles,
    orgAppPermissions: core.orgAppPermissions,
    appAccess: core.appAccess,
    groups: core.groups,
    accessPolicies: core.accessPolicies,
    apps: core.apps,
    invites: core.invites,
    entitlements: core.subscriptions,
    entitlementPlans: core.products,
    features: core.features,
  }
}

export type { CoreSessionClientOptions as WorkspaceSessionClientOptions }
