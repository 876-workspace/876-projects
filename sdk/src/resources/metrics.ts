import {
  metricDefinitionListResponseSchema,
  metricQueryResponseSchema,
} from '../metrics/result.js'
import type { MetricQuery, PlatformMetricQuery } from '../metrics/query.js'
import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import type { RequestOptions } from '../types.js'

function root(organizationId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/metrics`
}

const PLATFORM_ROOT = '/v1/platform/metrics'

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
    /** Counts across every organization. Internal credentials only. */
    platformDefinitions(options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${PLATFORM_ROOT}/definitions`,
          signal: options.signal,
        },
        metricDefinitionListResponseSchema
      )
    },
    platformQuery(body: PlatformMetricQuery, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${PLATFORM_ROOT}/query`,
          body,
          signal: options.signal,
        },
        metricQueryResponseSchema
      )
    },
  }
}
