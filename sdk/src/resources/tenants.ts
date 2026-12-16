import { z } from 'zod'
import type { PreferenceProfileKey } from '../preferences/profiles.js'
import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  workspaceIdentityResultSchema,
  workspaceLinkResultSchema,
  type WorkspaceIdentity,
} from '../types/workspace-identity.js'
import { publicSharingPolicySchema, type PublicSharingPolicy } from '../types/public-sharing.js'
import { workspaceExportPolicyPayloadSchema, type WorkspaceExportPolicy } from '../types/export-policy.js'
import { dependencyOrderPolicyPayloadSchema, type DependencyOrderPolicy } from '../types/dependency-order.js'
import { tenantSchema, type RequestOptions } from '../types.js'

export function createTenantsResource(runtime: Runtime) {
  const root = (organizationId: string) => `/v1/tenants/${encodeURIComponent(organizationId)}`
  const policy = (organizationId: string) => `${root(organizationId)}/public-sharing`
  const exportPolicy = (organizationId: string) => `${root(organizationId)}/export-policy`
  const dependencyOrderPolicy = (organizationId: string) => `${root(organizationId)}/dependency-order-policy`
  return {
    /** Reads the current signed-in organization's Projects-specific display identity. */
    readWorkspaceIdentity(organizationId: string, options: RequestOptions = {}) {
      return request(runtime, {
        method: 'GET', path: `${root(organizationId)}/workspace-identity`, signal: options.signal,
      }, workspaceIdentityResultSchema)
    },
    /** Saves the Projects display identity and reserves previous entry keys as aliases. */
    updateWorkspaceIdentity(organizationId: string, body: WorkspaceIdentity, options: RequestOptions = {}) {
      return request(runtime, {
        method: 'PUT', path: `${root(organizationId)}/workspace-identity`, body, signal: options.signal,
      }, workspaceIdentityResultSchema)
    },
    /** Resolves a Projects entry key only within the supplied organization. */
    resolveWorkspaceLink(organizationId: string, key: string, options: RequestOptions = {}) {
      return request(runtime, {
        method: 'GET', path: `${root(organizationId)}/workspace-links/${encodeURIComponent(key)}`, signal: options.signal,
      }, workspaceLinkResultSchema)
    },
    /** Reads the verified organization's anonymous publishing policy. */
    readPublicSharingPolicy(organizationId: string, options: RequestOptions = {}) {
      return request(runtime, { method: 'GET', path: policy(organizationId), signal: options.signal }, publicSharingPolicySchema)
    },
    /** Sets the organization publishing policy. Only verified admins can update it. */
    updatePublicSharingPolicy(organizationId: string, body: PublicSharingPolicy, options: RequestOptions = {}) {
      return request(runtime, { method: 'PUT', path: policy(organizationId), body, signal: options.signal }, publicSharingPolicySchema)
    },
    /** Reads this workspace's configured export ceiling. Requires a verified admin. */
    readExportPolicy(organizationId: string, options: RequestOptions = {}) {
      return request(runtime, { method: 'GET', path: exportPolicy(organizationId), signal: options.signal }, workspaceExportPolicyPayloadSchema)
    },
    /** Controls exports without changing the underlying record permissions. */
    updateExportPolicy(organizationId: string, policy: WorkspaceExportPolicy, options: RequestOptions = {}) {
      return request(runtime, { method: 'PUT', path: exportPolicy(organizationId), body: { policy }, signal: options.signal }, workspaceExportPolicyPayloadSchema)
    },
    /** Checks the signed-in person’s export ceiling; owning routes still enforce record access. */
    checkExportPolicy(organizationId: string, options: RequestOptions = {}) {
      return request(runtime, { method: 'GET', path: `${exportPolicy(organizationId)}/check`, signal: options.signal }, z.object({ allowed: z.literal(true) }))
    },
    /** Reads what happens when a status change goes against dependency order. Requires a verified admin. */
    readDependencyOrderPolicy(organizationId: string, options: RequestOptions = {}) {
      return request(runtime, { method: 'GET', path: dependencyOrderPolicy(organizationId), signal: options.signal }, dependencyOrderPolicyPayloadSchema)
    },
    /** Sets whether out-of-order status changes warn or are refused. Only verified admins can update it. */
    updateDependencyOrderPolicy(organizationId: string, policy: DependencyOrderPolicy, options: RequestOptions = {}) {
      return request(runtime, { method: 'PUT', path: dependencyOrderPolicy(organizationId), body: { policy }, signal: options.signal }, dependencyOrderPolicyPayloadSchema)
    },
    ensure(
      organizationId: string,
      options: RequestOptions & { onboarding?: boolean; preferenceProfile?: PreferenceProfileKey } = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: '/v1/tenants/ensure',
          body: {
            organizationId,
            onboarding: options.onboarding ?? false,
            ...(options.preferenceProfile ? { preferenceProfile: options.preferenceProfile } : {}),
          },
          signal: options.signal,
        },
        tenantSchema
      )
    },
    retrieve(organizationId: string, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `/v1/tenants/${encodeURIComponent(organizationId)}`,
          signal: options.signal,
        },
        tenantSchema
      )
    },
  }
}
