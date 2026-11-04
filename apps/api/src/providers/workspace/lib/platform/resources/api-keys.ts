import { adminRequest } from '../request.js'
import type { AdminRuntime } from '../runtime.js'
import type {
  ApiKey,
  ApiKeyWithSecret,
  ApiKeyCreateParams,
  ApiKeyUpdateParams,
  ApiKeyListParams,
  ApiKeyList,
  ApiKeyRollParams,
  ApiKeyUsageList,
  RequestOptions,
} from '../types.js'

/** Platform machine credentials. */
export function createAdminApiKeysResource(runtime: AdminRuntime) {
  const path = (id: string) => `/api-keys/${encodeURIComponent(id)}`
  return {
    list(params?: ApiKeyListParams) {
      return adminRequest<ApiKeyList>(runtime, {
        method: 'GET',
        path: '/api-keys',
        query: params,
      })
    },
    retrieve(id: string) {
      return adminRequest<ApiKey>(runtime, { method: 'GET', path: path(id) })
    },
    create(params: ApiKeyCreateParams, options?: RequestOptions) {
      return adminRequest<ApiKeyWithSecret>(runtime, {
        method: 'POST',
        path: '/api-keys',
        body: params,
        options,
      })
    },
    update(id: string, params: ApiKeyUpdateParams, options?: RequestOptions) {
      return adminRequest<ApiKey>(runtime, {
        method: 'PATCH',
        path: path(id),
        body: params,
        options,
      })
    },
    roll(id: string, params: ApiKeyRollParams, options?: RequestOptions) {
      return adminRequest<ApiKeyWithSecret>(runtime, {
        method: 'POST',
        path: `${path(id)}/roll`,
        body: params,
        options,
      })
    },
    disable(id: string, options?: RequestOptions) {
      return adminRequest<ApiKey>(runtime, {
        method: 'POST',
        path: `${path(id)}/disable`,
        options,
      })
    },
    enable(id: string, options?: RequestOptions) {
      return adminRequest<ApiKey>(runtime, {
        method: 'POST',
        path: `${path(id)}/enable`,
        options,
      })
    },
    revoke(id: string, params?: { reason?: string }, options?: RequestOptions) {
      return adminRequest<ApiKey>(runtime, {
        method: 'POST',
        path: `${path(id)}/revoke`,
        body: params,
        options,
      })
    },
    usage(id: string, params?: { days?: number }) {
      return adminRequest<ApiKeyUsageList>(runtime, {
        method: 'GET',
        path: `${path(id)}/usage`,
        query: params,
      })
    },
  }
}
