import type {
  IdentityDirectoryFeature,
  IdentityProvider,
} from '@876/projects/providers'
import { localIdentityRepository as repository } from './local.repository.js'
import { verifyLocalSession } from './local-auth.js'
import { localPlatformClient, localWorkspaceClient } from './local-clients.js'
import { LOCAL_APP_ID } from './local-directory.js'
import { localFailure as fail, localSuccess as ok } from '../local-result.js'

const unavailable = async () =>
  fail(
    'identity/local-unavailable',
    'This operation requires hosted identity services and is not available in local mode. Manage local access through the local directory records.'
  )
const denied = () =>
  fail(
    'identity/access-denied',
    'An active local session in this organization is required.'
  )
const page = <T>(data: T[]) => ({
  object: 'list' as const,
  data,
  has_more: false,
  url: '/local/directory',
  total_count: data.length,
})
type Member = NonNullable<Awaited<ReturnType<typeof repository.membership>>>
function member(row: Member) {
  return {
    object: 'organization_member' as const,
    id: row.id,
    user_id: row.userId,
    role: row.role,
    role_id: null,
    position: null,
    status: row.active && row.user.active ? 'active' : 'inactive',
    first_name: row.user.name,
    last_name: null,
    email: row.user.email,
    avatar: null,
    created_at: 0,
  }
}
async function appMembership(row: Member) {
  return {
    object: 'app_membership' as const,
    id: row.id,
    organization_id: row.organizationId,
    user_id: row.userId,
    membership_id: row.id,
    app_id: LOCAL_APP_ID,
    app_slug: '876-projects',
    app_name: 'Projects',
    status: row.active && row.user.active ? 'active' : 'inactive',
    assigned: row.active && row.user.active,
    entitled: true,
    app_role: null,
    permission_grants: row.permissions,
    permission_denies: [],
    effective_permissions: row.permissions,
    title: null,
    attributes: null,
    assigned_by: null,
    assigned_at: null,
    last_access_at: null,
    revoked_at: null,
    created_at: null,
    updated_at: null,
    entitled_modules: (await repository.modules(row.organizationId)).map(
      (item) => item.key
    ),
  }
}
async function sessionMember(
  token: string | undefined,
  organizationId: string
) {
  const session = token ? await verifyLocalSession(token) : null
  if (!session || session.organizationId !== organizationId) return null
  return repository.membership(organizationId, session.userId)
}

export const createLocalHostWorkspaceClient: IdentityProvider['createHostWorkspaceClient'] =
  (token) => ({
    members: {
      async list(org) {
        if (!(await sessionMember(token, org))) return denied()
        return ok(page((await repository.memberships(org)).map(member)))
      },
      async retrieveMe(org) {
        const row = await sessionMember(token, org)
        return row
          ? ok({ ...member(row), permissions: row.permissions })
          : denied()
      },
      async update(org, membershipId, params) {
        const actor = await sessionMember(token, org)
        if (!actor) return denied()
        if (
          !['admin', 'owner', 'super-admin', 'super_admin'].includes(
            actor.role.toLowerCase()
          )
        ) {
          return fail(
            'auth/forbidden',
            'Only an organization admin can change member roles.'
          )
        }
        if (actor.id === membershipId) {
          return fail('auth/forbidden', 'You cannot change your own role.')
        }
        const existing = await repository.membershipById(org, membershipId)
        if (!existing) return fail('identity/member-not-found')
        const role = params.role.trim().toLowerCase()
        const memberType = role === 'guest' ? 'guest' : 'member'
        const updated = await repository.updateMembershipRole(existing.id, {
          role,
          memberType,
        })
        return ok(member(updated))
      },
      async delete(org, membershipId) {
        const actor = await sessionMember(token, org)
        if (!actor) return denied()
        if (
          !['admin', 'owner', 'super-admin', 'super_admin'].includes(
            actor.role.toLowerCase()
          )
        ) {
          return fail(
            'auth/forbidden',
            'Only an organization admin can remove members.'
          )
        }
        if (actor.id === membershipId) {
          return fail('auth/forbidden', 'You cannot remove yourself.')
        }
        const existing = await repository.membershipById(org, membershipId)
        if (!existing) return fail('identity/member-not-found')
        await repository.deleteMembership(existing.id)
        return ok({
          object: 'organization_member' as const,
          id: existing.id,
          deleted: true as const,
        })
      },
    },
    invites: {
      list: unavailable,
      create: unavailable,
      revoke: unavailable,
    },
    appMemberships: {
      async listForMember(org, id) {
        if (!(await sessionMember(token, org))) return denied()
        const row = (await repository.memberships(org)).find(
          (item) => item.id === id
        )
        return row
          ? ok(page([await appMembership(row)]))
          : fail('identity/member-not-found')
      },
      create: unavailable,
      update: unavailable,
      delete: unavailable,
    },
    orgAppRoles: { list: unavailable },
    employees: { list: unavailable },
    groups: { list: unavailable },
  })

type AccountClient = ReturnType<IdentityProvider['createHostAccountClient']>
type AppAccessStart = Extract<
  Awaited<ReturnType<AccountClient['appAccess']['start']>>,
  { error: null }
>['data']

/**
 * The local directory's answer to an app's start. A local session is bound to
 * one organization, so no other can be preferred.
 */
async function localAppStart(
  token: string | undefined,
  appSlug: string
): Promise<AppAccessStart | null> {
  const session = token ? await verifyLocalSession(token) : null
  if (!session) return null
  const { organizationId, userId } = session
  const row = await repository.membership(organizationId, userId)
  if (!row?.active || !row.user.active || !row.organization.active) return null
  const [subscription, features] = await Promise.all([
    localWorkspaceClient.apps.entitlements.retrieve({
      organizationId,
      appSlug,
    }),
    localPlatformClient.features.evaluate({
      appSlug,
      userId,
      organizationId,
    }),
  ])
  return {
    user: { id: userId, status: 'active' },
    memberships: [
      {
        id: row.id,
        role: row.role,
        status: 'active',
        permissions: row.permissions,
        organization: {
          id: organizationId,
          name: row.organization.name,
          slug: row.organization.slug,
          status: 'active',
          logo_url: null,
        },
      },
    ],
    organization_id: organizationId,
    subscription: subscription.data,
    membership: await appMembership(row),
    features: features.error
      ? []
      : features.data.data.map((feature: IdentityDirectoryFeature) => ({
          slug: feature.slug,
        })),
    ...(features.error ? { features_unavailable: true } : {}),
  }
}

export const createLocalHostAccountClient: IdentityProvider['createHostAccountClient'] =
  (token) => ({
    appAccess: {
      async start(appSlug) {
        const started = await localAppStart(token, appSlug)
        return started ? ok(started) : denied()
      },
    },
    appMemberships: {
      me: {
        async retrieve({ organizationId, appId }) {
          const row = await sessionMember(token, organizationId)
          if (!row) return denied()
          return appId === LOCAL_APP_ID
            ? ok(await appMembership(row))
            : fail('identity/app-not-found')
        },
      },
    },
  })

export function localHostPlatformClient(
  client: ReturnType<IdentityProvider['createPlatformClient']>,
  workspace: ReturnType<IdentityProvider['createWorkspaceClient']>
): ReturnType<IdentityProvider['createHostPlatformClient']> {
  return {
    users: client.users,
    memberships: {
      async listRouting({ userId, orgSlug, status }) {
        const rows = await repository.routingMemberships(userId)
        return ok({
          data: rows
            .filter(
              (row) =>
                row.active &&
                row.user.active &&
                row.organization.active &&
                (!orgSlug || row.organization.slug === orgSlug) &&
                (!status || status === 'active')
            )
            .map((row) => ({
              id: row.id,
              role: row.role,
              status: 'active',
              permissions: row.permissions,
              organization: {
                id: row.organizationId,
                name: row.organization.name,
                slug: row.organization.slug,
                status: 'active',
                logo_url: null,
              },
            })),
        })
      },
    },
    subscriptions: {
      retrieve: workspace.apps.entitlements.retrieve,
      create: unavailable,
    },
    organizations: { create: unavailable },
    provisioning: { retrievePublished: unavailable },
    features: {
      evaluate: client.features.evaluate,
      async evaluateDetails(input) {
        const result = await client.features.evaluate(input)
        if (result.error) return result
        return ok({
          ...result.data,
          data: result.data.data.map((feature: IdentityDirectoryFeature) => ({
            object: 'feature_evaluation' as const,
            feature,
            rollout_source: 'local' as const,
            global_enabled: feature.enabled,
            parent_enabled: true,
            module_gated: false,
            module_entitled: true,
            organization_override: feature.enabled,
            user_override: null,
            enabled: feature.enabled,
          })),
        })
      },
    },
  }
}
