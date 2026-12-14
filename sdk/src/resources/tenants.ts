import type { PreferenceProfileKey } from '../preferences/profiles.js'
import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import { tenantSchema, type RequestOptions } from '../types.js'

export function createTenantsResource(runtime: Runtime) {
  return {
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
