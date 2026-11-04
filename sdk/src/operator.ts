import { createGuidanceAdminResource } from './resources/guidance.js'
import { buildRuntime } from './runtime.js'

import { createProjectsClient } from './client.js'
import { buildIntegrationRuntime } from './integration.js'
import { createIntegrationClientsResource } from './resources/integration-clients.js'
import { createIntegrationMetricsResource } from './resources/integration-metrics.js'
import { createImportJobsResource } from './resources/import-jobs.js'
import { createWebhookEndpointsResource } from './resources/webhook-endpoints.js'
import type { ClientOptions } from './types.js'
import type { ServiceCredential } from './shared/core/service-auth/client.js'

/**
 * Operator access to Projects. Projects currently shares the service
 * credential route with service callers. The platform administration
 * resources ride the same service credential; an operator never holds an
 * integration token.
 */
export function createProjectsOperatorClient(
  options: ClientOptions & { credential: ServiceCredential }
) {
  const adminRuntime = buildIntegrationRuntime({
    baseUrl: options.baseUrl,
    credential: options.credential,
    fetch: options.fetch,
    requestId: options.requestId,
  })

  return {
    ...createProjectsClient(options),
    guidanceAdmin: createGuidanceAdminResource(buildRuntime(options)),
    integrationClients: createIntegrationClientsResource(adminRuntime),
    webhookEndpoints: createWebhookEndpointsResource(adminRuntime),
    importJobs: createImportJobsResource(adminRuntime),
    metrics: createIntegrationMetricsResource(adminRuntime),
  }
}

export type ProjectsOperatorClient = ReturnType<
  typeof createProjectsOperatorClient
>
export type ProjectsOperatorClientOptions = ClientOptions
