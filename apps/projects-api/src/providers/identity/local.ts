import { create876PlatformClient } from '@876/core/platform'
import { create876WorkspaceServiceClient } from '@876/workspace/service'
import { sendClientRequest } from '@876/core/client'
import {
  API_KEY_HEADER,
  SERVICE_TOKEN_HEADER,
} from '@876/core/service-auth/claims'
import type { IdentityProvider } from './types.js'
import { localIdentityRepository as repository } from './local.repository.js'
import { verifyLocalSession } from './local-auth.js'
import { LOCAL_APP_ID, localDirectoryFetch } from './local-directory.js'
import { localCredential } from '../local-result.js'
import { exchangeLocalServiceToken } from './local-service.js'
import {
  createLocalHostWorkspaceClient,
  createLocalHostAccountClient,
  localHostPlatformClient,
} from './local-host.js'

const options = () => ({
  baseUrl: 'http://projects.local',
  credential: localCredential,
  fetch: localDirectoryFetch,
})
export const identityLocal: IdentityProvider = {
  exchangeProjectsServiceToken: exchangeLocalServiceToken,
  createHostPlatformClient: () =>
    localHostPlatformClient(
      create876PlatformClient(options()),
      create876WorkspaceServiceClient(options())
    ),
  createHostWorkspaceClient: createLocalHostWorkspaceClient,
  createHostAccountClient: createLocalHostAccountClient,
  serviceCredential: () => localCredential,
  apiKeyHeader: API_KEY_HEADER,
  serviceTokenHeader: SERVICE_TOKEN_HEADER,
  createPlatformClient: () => create876PlatformClient(options()),
  createWorkspaceClient: () => create876WorkspaceServiceClient(options()),
  sendClientRequest: (_transport, init) => sendClientRequest(options(), init),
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
      memberType: row.memberType === 'guest' ? 'guest' : 'member',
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
  async resolveCommercialModules(organizationId) {
    if (!(await repository.organization(organizationId))?.active) return []
    return (await repository.modules(organizationId)).map((row) => row.key)
  },
}
