import { resolveSessionAccess } from '../../platform/session-access.js'
import { verifySessionToken } from '../../platform/session-verifier.js'
import { isWorkspaceMember } from '../../platform/workspace-membership.js'
import { coreTeamGet, loadCoreTeamPeople } from '../../platform/team-identity.js'
import { resolveCommercialModules } from '../../platform/module-entitlements.js'
import type { IdentityProvider } from './types.js'
import { create876PlatformClient, appResourceEntitlementsSchema } from '@876/core/platform'
import { create876WorkspaceServiceClient } from '@876/workspace/service'
import { sendClientRequest } from '@876/core/client'
import { API_KEY_HEADER, SERVICE_TOKEN_HEADER } from '@876/core/service-auth/claims'
import { createServiceCredential, type ServiceCredential } from '@876/core/service-auth/client'

let credential: ServiceCredential | undefined
export function serviceCredential(): ServiceCredential {
  credential ??= createServiceCredential({ secretKey: process.env.API_876_SECRET_KEY, apiUrl: process.env.API_URL })
  return credential
}
export function resetServiceCredentialForTest(replacement?: ServiceCredential) {
  credential = replacement
}

export const identity876: IdentityProvider = {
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
