import { resolveSessionAccess } from '../../platform/session-access.js'
import { exchangeProjectsServiceToken } from './service-token.js'
import { verifySessionToken } from '../../platform/session-verifier.js'
import { isWorkspaceMember } from '../../platform/workspace-membership.js'
import {
  coreTeamGet,
  loadCoreTeamPeople,
} from '../../platform/team-identity.js'
import { resolveCommercialModules } from '../../platform/module-entitlements.js'
import type { IdentityProvider } from './types.js'
import {
  create876PlatformClient,
  appResourceEntitlementsSchema,
} from '@876/core/platform'
import { create876WorkspaceServiceClient } from '@876/workspace/service'
import { create876WorkspaceSessionClient } from '@876/workspace/session'
import { create876AccountClient } from '@876/account'
import { sendClientRequest } from '@876/core/client'
import {
  API_KEY_HEADER,
  SERVICE_TOKEN_HEADER,
} from '@876/core/service-auth/claims'
import {
  createServiceCredential,
  type ServiceCredential,
} from '@876/core/service-auth/client'

let credential: ServiceCredential | undefined
export function serviceCredential(): ServiceCredential {
  credential ??= createServiceCredential({
    secretKey: process.env.API_876_SECRET_KEY,
    apiUrl: process.env.API_URL,
  })
  return credential
}
export function resetServiceCredentialForTest(replacement?: ServiceCredential) {
  credential = replacement
}

function sessionFetch(requestId?: string): typeof fetch {
  return (input, init) => {
    const headers = new Headers(init?.headers)
    if (requestId) headers.set('x-request-id', requestId)
    return fetch(input, { ...init, headers })
  }
}

export const identity876: IdentityProvider = {
  exchangeProjectsServiceToken,
  createHostPlatformClient: (requestId) =>
    create876PlatformClient({
      baseUrl: process.env.API_URL,
      credential: serviceCredential(),
      requestId,
    }),
  createHostWorkspaceClient: (accessToken, requestId) =>
    create876WorkspaceSessionClient({
      baseUrl: process.env.API_URL?.trim() || 'http://localhost:4000',
      apiKey: process.env.API_876_SECRET_KEY?.trim(),
      accessToken,
      fetch: sessionFetch(requestId),
    }),
  createHostAccountClient: (accessToken, requestId) =>
    create876AccountClient({
      baseUrl: process.env.API_URL?.trim() || 'http://localhost:4000',
      apiKey: process.env.API_876_SECRET_KEY?.trim(),
      accessToken,
      fetch: sessionFetch(requestId),
    }),
  serviceCredential,
  apiKeyHeader: API_KEY_HEADER,
  serviceTokenHeader: SERVICE_TOKEN_HEADER,
  createPlatformClient: create876PlatformClient,
  createWorkspaceClient: create876WorkspaceServiceClient,
  sendClientRequest,
  verifySessionToken,
  resolveSessionAccess: ({ token, userId, organizationId }) =>
    resolveSessionAccess({ token, userId, organizationId }),
  isWorkspaceMember,
  loadCoreTeamPeople,
  coreTeamGet,
  resolveCommercialModules,
}

export { create876WorkspaceServiceClient, appResourceEntitlementsSchema }
