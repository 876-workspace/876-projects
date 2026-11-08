import type { SessionAccessResult } from '../../platform/session-access.js'
import type { VerifiedSession } from '../../platform/session-verifier.js'
import type { CoreTeamPerson } from '../../platform/team-identity.js'

/** Identity operations required by Projects routes and services. */
type CoreClient = ReturnType<
  typeof import('../core/platform/index.js').create876PlatformClient
>
type WorkspaceClient = ReturnType<
  typeof import('../workspace/service.js').create876WorkspaceServiceClient
>
type ProjectsCoreClient = {
  users: Pick<CoreClient['users'], 'retrieve'>
  memberships: Pick<CoreClient['memberships'], 'list'>
  features: Pick<CoreClient['features'], 'evaluate'>
}
type ProjectsWorkspaceClient = {
  apps: {
    entitlements: Pick<WorkspaceClient['apps']['entitlements'], 'retrieve'>
    resourceEntitlements: Pick<
      WorkspaceClient['apps']['resourceEntitlements'],
      'retrieve'
    >
  }
  modules: {
    entitlements: Pick<WorkspaceClient['modules']['entitlements'], 'list'>
  }
}
export interface IdentityProvider {
  /** Host identity of this product; generic consumers never hardcode a distribution slug. */
  readonly appSlug: string
  proxyAuth: typeof import('./auth.js').proxyIdentityAuth
  exchangeProjectsServiceToken(
    secretKey: string,
    input: { audience: 'projects'; organizationId?: string }
  ): Promise<{ status: number; payload: unknown }>
  createHostPlatformClient(
    requestId?: string
  ): import('@876/projects/host-contracts/platform').PlatformOperations
  createHostWorkspaceClient(
    accessToken?: string,
    requestId?: string
  ): import('@876/projects/host-contracts/workspace').WorkspaceOperations
  createHostAccountClient(
    accessToken?: string,
    requestId?: string
  ): import('@876/projects/host-contracts/account').AccountOperations
  serviceCredential(): import('@876/projects/shared/core/service-auth/client').ServiceCredential
  readonly apiKeyHeader: string
  readonly serviceTokenHeader: string
  createPlatformClient(
    ...args: Parameters<
      typeof import('../core/platform/index.js').create876PlatformClient
    >
  ): ProjectsCoreClient
  sendClientRequest: typeof import('@876/projects/shared/core/client/index').sendClientRequest
  createWorkspaceClient(
    ...args: Parameters<
      typeof import('../workspace/service.js').create876WorkspaceServiceClient
    >
  ): ProjectsWorkspaceClient
  verifySessionToken(token: string): Promise<VerifiedSession | null>
  resolveSessionAccess(input: {
    token: string
    userId: string
    organizationId: string
  }): Promise<SessionAccessResult>
  isWorkspaceMember(
    organizationId: string,
    userId: string
  ): Promise<boolean | null>
  loadCoreTeamPeople(organizationId: string): Promise<CoreTeamPerson[]>
  coreTeamGet(path: string, organizationId: string): Promise<unknown>
}

/**
 * Authentication half of an identity provider: who is signing in and which
 * session token is valid. Community ships `local` (password) and `oidc`
 * (sign-in handled by `oidc.ts`, sessions issued as local sessions); a hosted
 * distribution supplies its own.
 */
export type AuthenticationProvider = Pick<
  IdentityProvider,
  | 'proxyAuth'
  | 'exchangeProjectsServiceToken'
  | 'verifySessionToken'
  | 'serviceCredential'
  | 'apiKeyHeader'
  | 'serviceTokenHeader'
>

/**
 * Directory half of an identity provider: organizations, memberships, roles
 * and team people. Authentication never decides membership; the directory does.
 */
export type DirectoryProvider = Pick<
  IdentityProvider,
  | 'appSlug'
  | 'resolveSessionAccess'
  | 'isWorkspaceMember'
  | 'loadCoreTeamPeople'
  | 'coreTeamGet'
  | 'createPlatformClient'
  | 'createWorkspaceClient'
  | 'createHostPlatformClient'
  | 'createHostWorkspaceClient'
  | 'createHostAccountClient'
  | 'sendClientRequest'
>
