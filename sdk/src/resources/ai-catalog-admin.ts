import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  aiCatalogFamilyUpdateResultSchema,
  aiCatalogModelUpdateResultSchema,
  aiCatalogSyncRunListSchema,
  aiCatalogSyncTriggerResultSchema,
  type AiCatalogFamilyUpdateInput,
  type AiCatalogModelUpdateInput,
  type RequestOptions,
} from '../types.js'

export type ListPlatformSyncRunsQuery = {
  source?: string
  limit?: number
}

export function createAiCatalogAdminResource(runtime: Runtime) {
  return {
    sync(options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'POST',
          path: '/v1/platform/ai-catalog/sync',
          signal: options.signal,
        },
        aiCatalogSyncTriggerResultSchema
      )
    },
    updateFamily(
      key: string,
      input: AiCatalogFamilyUpdateInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: `/v1/platform/ai-catalog/families/${encodeURIComponent(key)}`,
          body: input,
          signal: options.signal,
        },
        aiCatalogFamilyUpdateResultSchema
      )
    },
    updateModel(
      key: string,
      input: AiCatalogModelUpdateInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: `/v1/platform/ai-catalog/models/${encodeURIComponent(key)}`,
          body: input,
          signal: options.signal,
        },
        aiCatalogModelUpdateResultSchema
      )
    },
    syncRuns(query: ListPlatformSyncRunsQuery & RequestOptions = {}) {
      const search = new URLSearchParams()
      if (query.source) search.set('source', query.source)
      if (typeof query.limit === 'number')
        search.set('limit', String(query.limit))
      const qs = search.toString()
      return request(
        runtime,
        {
          method: 'GET',
          path: `/v1/platform/ai-catalog/sync-runs${qs ? `?${qs}` : ''}`,
          signal: query.signal,
        },
        aiCatalogSyncRunListSchema
      )
    },
  }
}
