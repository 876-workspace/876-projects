import {
  integrationRequest,
  type IntegrationRuntime,
} from '../integration-request.js'
import {
  metricsSummarySchema,
  type IntegrationRequestOptions,
} from '../integration-schemas.js'

export function createIntegrationMetricsResource(runtime: IntegrationRuntime) {
  return {
    summary(options: IntegrationRequestOptions = {}) {
      return integrationRequest(
        runtime,
        'internal',
        {
          method: 'GET',
          path: '/internal/metrics/summary',
          signal: options.signal,
        },
        metricsSummarySchema
      )
    },
  }
}
