import type { ServicePrincipal } from '../shared/core/service-auth/claims.js'
import type { ServiceCredential } from '../shared/core/service-auth/client.js'
import type { TeamFlag } from '../teams/contracts.js'
import type { ClientError, Result } from '../types.js'
import type { AccountProviderOperations } from '../host-contracts/account.js'
import type {
  BillingCapabilities,
  BillingOperations,
} from '../host-contracts/billing.js'
import type { InvoicesOperations } from '../host-contracts/invoices.js'
import type { PlatformOperations } from '../host-contracts/platform.js'
import type { StorageOperations } from '../host-contracts/storage.js'
import type { TimeOperations } from '../host-contracts/time.js'
import type { WorkOperations } from '../host-contracts/work.js'
import type { WorkspaceOperations } from '../host-contracts/workspace.js'
import type { RuntimeCapabilities } from '../delivery-capabilities.js'

export interface TeamEntitlements {
  maxTeams: number | null
  groupSync?: boolean
  privateTeams?: boolean
  maxHierarchyDepth?: number | null
  perTeamPolicy?: boolean
  privateTeamspaces?: boolean
}
export type TeamEntitlementResolver = (
  organizationId: string
) => Promise<TeamEntitlements | null>

/** Product decisions only: no plan, price or subscription representation. */
export interface EntitlementsProvider {
  /** Optional grants come only from fresh, verified identity access on the same provider. */
  resolveModules(
    organizationId: string,
    verifiedModules?: readonly string[]
  ): Promise<string[] | null>
  resolveTeamEntitlements: TeamEntitlementResolver
}

/**
 * Provider-contract session shapes shared by identity providers and the
 * host. Hosted implementations type against these public contracts instead
 * of importing application-internal source paths.
 */
export type VerifiedSession = {
  userId: string
  organizationId: string
  realm: string
}

export type SessionAccess = {
  userId: string
  organizationId: string
  appId: string
  modules: string[]
  permissions: string[]
  membershipId?: string
  organizationRole?: string
  memberType?: 'member' | 'guest' | 'unknown'
}

export type SessionAccessResult =
  | { status: 'ok'; access: SessionAccess }
  | { status: 'denied' }
  | { status: 'unavailable' }

export type CoreTeamPerson = {
  membershipId: string
  userId: string
  organizationRole: string
  status: string
  memberType: 'member' | 'guest' | 'unknown'
  projectsAccess: boolean
  permissions: string[]
}

/** Plain error value returned by provider operations that map upstream failures. */
export type ProviderError = {
  code: string
  message: string
  httpStatus: number
  description?: string
  param?: string
  details?: Record<string, unknown>
}

export type ProviderServiceAuthDecision =
  | { ok: true; principal: ServicePrincipal }
  | { ok: false; reason: 'unauthenticated' | 'forbidden' }

/** Verifies scoped service credentials presented to Projects routes. */
export type ProviderServiceAuthenticator = {
  authenticate(
    getHeader: (name: string) => string | undefined
  ): Promise<ServicePrincipal | null>
  authorize(
    getHeader: (name: string) => string | undefined,
    requirement: { scope: string; organizationId: string | null }
  ): Promise<ProviderServiceAuthDecision>
}

/* eslint-disable @typescript-eslint/no-explicit-any -- structural stand-ins for directory result envelopes */
type DirectoryResult = Promise<any>
type DirectoryListResult<T> = Promise<
  | { data: { data: T[] } & Record<string, unknown>; error: null }
  | { data: null; error: ClientError }
>
/** Directory membership row as returned by the identity directory. */
export type IdentityDirectoryMembership = {
  organization_id: string
  user_id: string
  status: string
  role: string
  [key: string]: unknown
}
/** Feature row as returned by the identity directory. */
export type IdentityDirectoryFeature = {
  enabled: boolean
  [key: string]: unknown
}
/** Options accepted by identity directory and workspace clients. */
export type IdentityClientOptions = {
  baseUrl?: string
  credential?: ServiceCredential
  requestId?: string
  fetch?: (url: string | URL | Request, init?: RequestInit) => Promise<Response>
  [key: string]: unknown
}
type DirectoryUsers = { retrieve(...args: any[]): DirectoryResult }
export type IdentityDirectoryClient = {
  users: DirectoryUsers
  memberships: {
    list(...args: any[]): DirectoryListResult<IdentityDirectoryMembership>
  }
  features: { evaluate(...args: any[]): DirectoryResult }
}
export type IdentityWorkspaceClient = {
  apps: {
    entitlements: { retrieve(...args: any[]): DirectoryResult }
    resourceEntitlements: { retrieve(...args: any[]): DirectoryResult }
  }
  modules: { entitlements: { list(...args: any[]): DirectoryResult } }
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Identity operations required by Projects routes and services. */
export interface IdentityAuthRequest {
  method: string
  headers: Headers
  body?: Uint8Array
  search: string
}

export interface IdentityProvider {
  /** Host identity of this product; generic consumers never hardcode a distribution slug. */
  readonly appSlug: string
  proxyAuth(path: string, init: IdentityAuthRequest): Promise<Response>
  exchangeProjectsServiceToken(
    secretKey: string,
    input: { audience: 'projects'; organizationId?: string }
  ): Promise<{ status: number; payload: unknown }>
  createHostPlatformClient(requestId?: string): PlatformOperations
  createHostWorkspaceClient(
    accessToken?: string,
    requestId?: string
  ): WorkspaceOperations
  createHostAccountClient(
    accessToken?: string,
    requestId?: string
  ): AccountProviderOperations
  /** Scoped service-credential verification for Projects routes. */
  readonly serviceAuthenticator: ProviderServiceAuthenticator
  serviceCredential(): ServiceCredential
  readonly apiKeyHeader: string
  readonly serviceTokenHeader: string
  createPlatformClient(options?: IdentityClientOptions): IdentityDirectoryClient
  createWorkspaceClient(
    options?: IdentityClientOptions
  ): IdentityWorkspaceClient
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

export interface FlagsProvider {
  resolveTeamFlags(organizationId: string): Promise<Set<TeamFlag>>
  evaluateTeamFlags(organizationId: string): Promise<Set<TeamFlag>>
}

/** Storage operations Projects uses for artifacts, plans, and attachments. */
export interface StorageProvider {
  createClient(): StorageOperations
}

/** Only invoice drafting and the finance projection used by Projects. */
export interface BillingProvider {
  /** Existing hosted adapters may omit this field until they advertise capabilities. */
  readonly capabilities?: BillingCapabilities
  /** An in-process provider can persist the draft and mark its entries atomically. */
  createProjectDraft?(
    entries: ProjectInvoiceDraftEntries,
    ...invoice: Parameters<InvoicesOperations['invoices']['create']>
  ): ReturnType<InvoicesOperations['invoices']['create']>
  createClient(): InvoicesOperations & {
    /** One tenant-scoped page of Billing projects linked back to Projects IDs. */
    billingProjects?: {
      list?(organizationId: string): Promise<
        Result<{
          data: readonly {
            projectsProjectId: string | null
            customerId: string
            currency: string
          }[]
          has_more: boolean
        }>
      >
    }
  }
  createSessionClient(
    organizationId: string,
    accessToken?: string,
    requestId?: string
  ): BillingOperations
}

export interface ProjectInvoiceDraftEntries {
  tenantId: string
  projectId: string
  entryIds: readonly string[]
}

export interface WorkProvider<TError extends ProviderError = ProviderError> {
  /**
   * Renews whatever the provider authenticates to Work with before it ends. The
   * host calls it on a timer; an installation with nothing to renew omits it.
   */
  keepCredentialFresh?(): Promise<void>
  workClient(): WorkOperations
  /** The calendar a person's new events go on: their primary one. */
  ensurePrimaryCalendarId(
    organizationId: string,
    userId: string
  ): Promise<string | TError>
  workErrorToProjects(error: ClientError | null | undefined): TError
  projectsIssueWorkContext(issueId: string): {
    service: 'projects'
    resource: 'issue'
    id: string
  }
  projectsGoalWorkContext(goalId: string): {
    service: 'projects'
    resource: 'goal'
    id: string
  }
  projectsEventWorkContext(eventId: string): {
    service: 'projects'
    resource: 'event'
    id: string
  }
  projectsProjectWorkContext(projectId: string): {
    service: 'projects'
    resource: 'project'
    id: string
  }
}

/** Session authority is retained when a host forwards a signed-in user's token. */
export interface TimeProvider {
  readonly kind: string
  readonly enabled: boolean
  createClient(context: {
    accessToken?: string
    actorUserId?: string
    requestId?: string
  }): TimeOperations
}

/** Runtime features and capabilities advertised by this Projects edition. */
export interface RuntimeFeaturesProvider {
  getCapabilities(organizationId: string): Promise<RuntimeCapabilities>
}

export interface PreferencePolicyProvider {
  /** Profile applied once when the organization's Projects tenant is created. */
  profileFor(organizationId: string): Promise<string>
  /** Settings the edition locks for this organization (Phase 16b). */
  locks(organizationId: string): Promise<{ key: string; value: unknown }[]>
}

export interface ProjectsProviders<
  TError extends ProviderError = ProviderError,
> {
  identity: IdentityProvider
  entitlements: EntitlementsProvider
  flags: FlagsProvider
  storage: StorageProvider
  billing: BillingProvider
  work: WorkProvider<TError>
  time: TimeProvider
  runtimeFeatures: RuntimeFeaturesProvider
  preferencePolicy: PreferencePolicyProvider
}

export interface ProjectsProviderEntry<
  TError extends ProviderError = ProviderError,
> {
  readonly hostedProvidersInstalled: boolean
  createHostedProviders(): ProjectsProviders<TError>
}
