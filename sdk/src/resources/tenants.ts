import { z } from 'zod'
import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import { workspaceExportPolicyPayloadSchema, type WorkspaceExportPolicy } from '../types/export-policy.js'
import { tenantSchema, type RequestOptions } from '../types.js'

export function createTenantsResource(runtime: Runtime) {
  const root = (organizationId: string) => `/v1/tenants/${encodeURIComponent(organizationId)}/export-policy`
  return {
    /** Reads this workspace's configured export ceiling. Requires a verified admin. */
    readExportPolicy(organizationId: string, options: RequestOptions = {}) {
      return request(runtime, { method: 'GET', path: root(organizationId), signal: options.signal }, workspaceExportPolicyPayloadSchema)
    },
    /** Controls exports without changing the underlying record permissions. */
    updateExportPolicy(organizationId: string, policy: WorkspaceExportPolicy, options: RequestOptions = {}) {
      return request(runtime, { method: 'PUT', path: root(organizationId), body: { policy }, signal: options.signal }, workspaceExportPolicyPayloadSchema)
    },
    /** Checks the signed-in person’s export ceiling; owning routes still enforce record access. */
    checkExportPolicy(organizationId: string, options: RequestOptions = {}) {
      return request(runtime, { method: 'GET', path: `${root(organizationId)}/check`, signal: options.signal }, z.object({ allowed: z.literal(true) }))
    },
    ensure(
      organizationId: string,
      options: RequestOptions & { onboarding?: boolean } = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: '/v1/tenants/ensure',
          body: { organizationId, onboarding: options.onboarding ?? false },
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
