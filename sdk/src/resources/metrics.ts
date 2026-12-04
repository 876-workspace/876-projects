import {
  metricDefinitionListResponseSchema,
  metricQueryResponseSchema,
} from '../metrics/result.js'
import type { MetricQuery } from '../metrics/query.js'
import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import type { RequestOptions } from '../types.js'

function root(organizationId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/metrics`
}

export function createMetricsResource(runtime: Runtime) {
  return {
    definitions(organizationId: string, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/definitions`,
          signal: options.signal,
        },
        metricDefinitionListResponseSchema
      )
    },
    query(
      organizationId: string,
      body: MetricQuery,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/query`,
          body,
          signal: options.signal,
        },
        metricQueryResponseSchema
      )
    },
  }
}
