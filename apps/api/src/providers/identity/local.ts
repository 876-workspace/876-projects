import { localPlatformClient, localWorkspaceClient } from './local-clients.js'
import {
  API_KEY_HEADER,
  SERVICE_TOKEN_HEADER,
} from '@876/projects/shared/core/service-auth/claims'
import type { IdentityProvider } from '@876/projects/providers'
import { localIdentityRepository as repository } from './local.repository.js'
import { verifyLocalSession } from './local-auth.js'
import { LOCAL_APP_ID, localDirectoryFetch } from './local-directory.js'
import { localCredential } from '../local-result.js'
import {
  exchangeLocalServiceToken,
  localServiceAuthenticator,
} from './local-service.js'
import {
  createLocalHostWorkspaceClient,
  createLocalHostAccountClient,
  localHostPlatformClient,
} from './local-host.js'

export const identityLocal: IdentityProvider = {
  appSlug: '876-projects',
  // Local authentication is exposed by /local/auth, not the hosted cookie bridge.
  proxyAuth: async () =>
    Response.json(
      {
        data: null,
        error: {
          code: 'auth/unavailable',
          message: 'Use the local authentication endpoints.',
        },
      },
      { status: 404 }
    ),
  exchangeProjectsServiceToken: exchangeLocalServiceToken,
  createHostPlatformClient: () =>
    localHostPlatformClient(localPlatformClient, localWorkspaceClient),
  createHostWorkspaceClient: createLocalHostWorkspaceClient,
  createHostAccountClient: createLocalHostAccountClient,
  serviceAuthenticator: localServiceAuthenticator,
  serviceCredential: () => localCredential,
  apiKeyHeader: API_KEY_HEADER,
  serviceTokenHeader: SERVICE_TOKEN_HEADER,
  createPlatformClient: () => localPlatformClient,
  createWorkspaceClient: () => localWorkspaceClient,
  verifySessionToken: verifyLocalSession,
  async resolveSessionAccess({ token, userId, organizationId }) {
    const verified = await verifyLocalSession(token)
    if (
      !verified ||
      verified.userId !== userId ||
      verified.organizationId !== organizationId
    )
      return { status: 'denied' }
    const membership = await repository.membership(organizationId, userId)
    if (
      !membership?.active ||
      !membership.user.active ||
      !membership.organization.active
    )
      return { status: 'denied' }
    return {
      status: 'ok',
      access: {
        userId,
        organizationId,
        appId: LOCAL_APP_ID,
        membershipId: membership.id,
        organizationRole: membership.role,
        memberType:
          membership.memberType === 'member'
            ? 'member'
            : membership.memberType === 'guest'
              ? 'guest'
              : 'unknown',
        permissions: membership.permissions,
        modules: (await repository.modules(organizationId)).map(
          (row) => row.key
        ),
      },
    }
  },
  async isWorkspaceMember(organizationId, userId) {
    const row = await repository.membership(organizationId, userId)
    return Boolean(row?.active && row.user.active && row.organization.active)
  },
  async loadCoreTeamPeople(organizationId) {
    return (await repository.memberships(organizationId)).map((row) => ({
      membershipId: row.id,
      userId: row.userId,
      organizationRole: row.role,
      status:
        row.active && row.user.active && row.organization.active
          ? 'active'
          : 'inactive',
      memberType:
        row.memberType === 'member'
          ? 'member'
          : row.memberType === 'guest'
            ? 'guest'
            : 'unknown',
      projectsAccess: row.active && row.user.active && row.organization.active,
      permissions: row.permissions,
    }))
  },
  async coreTeamGet(path, organizationId) {
    const url = new URL(path, 'http://projects.local')
    const pathOrg = url.pathname.split('/')[2]
    if (
      url.pathname.startsWith('/organizations/') &&
      decodeURIComponent(pathOrg ?? '') !== organizationId
    )
      throw new Error('Local directory organization mismatch.')
    url.searchParams.set('organization_id', organizationId)
    const response = await localDirectoryFetch(url)
    if (!response.ok) return null
    return ((await response.json()) as { data: unknown }).data
  },
}
