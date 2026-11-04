import { Request } from '../request.js'
import type { Runtime } from '../runtime.js'
import { brandingResourceSchema } from '../schemas.js'
import type { Branding, BrandingUpdateParams, RequestOptions } from '@876/projects/shared/billing/types/index'

export function createBrandingResource(runtime: Runtime) {
  return {
    retrieve(options?: RequestOptions) {
      return Request<Branding>(
        runtime,
        { method: 'GET', path: '/api/v1/branding', signal: options?.signal },
        brandingResourceSchema
      )
    },
    update(params: BrandingUpdateParams, options?: RequestOptions) {
      return Request<Branding>(
        runtime,
        {
          method: 'PATCH',
          path: '/api/v1/branding',
          body: params,
          signal: options?.signal,
        },
        brandingResourceSchema
      )
    },
  }
}
