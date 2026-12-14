import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import { publicSharingPolicySchema, type PublicSharingPolicy } from '../types/public-sharing.js'
import { tenantSchema, type RequestOptions } from '../types.js'

export function createTenantsResource(runtime: Runtime) {
  const policy = (organizationId: string) => `/v1/tenants/${encodeURIComponent(organizationId)}/public-sharing`
  return {
    /** Reads the verified organization's anonymous publishing policy. */
    readPublicSharingPolicy(organizationId: string, options: RequestOptions = {}) {
      return request(runtime, { method: 'GET', path: policy(organizationId), signal: options.signal }, publicSharingPolicySchema)
    },
    /** Sets the organization publishing policy. Only verified admins can update it. */
    updatePublicSharingPolicy(organizationId: string, body: PublicSharingPolicy, options: RequestOptions = {}) {
      return request(runtime, { method: 'PUT', path: policy(organizationId), body, signal: options.signal }, publicSharingPolicySchema)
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
