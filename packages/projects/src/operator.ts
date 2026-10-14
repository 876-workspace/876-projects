import 'server-only'
import { createGuidanceAdminResource } from './resources/guidance'
import { buildRuntime } from './runtime'

import { create876ProjectsClient } from './client'
import { buildIntegrationRuntime } from './integration'
import { createIntegrationClientsResource } from './resources/integration-clients'
import { createIntegrationMetricsResource } from './resources/integration-metrics'
import { createImportJobsResource } from './resources/import-jobs'
import { createWebhookEndpointsResource } from './resources/webhook-endpoints'
import type { ClientOptions } from './types'

/**
 * 876 operator access to Projects. Projects currently shares the service
 * credential route with service callers. The platform administration
 * resources ride the same service credential; an operator never holds an
 * integration token.
 */
export function create876ProjectsOperatorClient(options: ClientOptions) {
  const adminRuntime = buildIntegrationRuntime({
    baseUrl: options.baseUrl,
    credential: options.credential,
    fetch: options.fetch,
    requestId: options.requestId,
  })

  return {
    ...create876ProjectsClient(options),
    guidanceAdmin: createGuidanceAdminResource(buildRuntime(options)),
    integrationClients: createIntegrationClientsResource(adminRuntime),
    webhookEndpoints: createWebhookEndpointsResource(adminRuntime),
    importJobs: createImportJobsResource(adminRuntime),
    metrics: createIntegrationMetricsResource(adminRuntime),
  }
}

export type ProjectsOperatorClient = ReturnType<
  typeof create876ProjectsOperatorClient
>
export type ProjectsOperatorClientOptions = ClientOptions
