import { createAiCatalogAdminResource } from './resources/ai-catalog-admin.js'
import { createGuidanceAdminResource } from './resources/guidance.js'
import { buildRuntime } from './runtime.js'

import { createProjectsClient, type ProjectsClient } from './client.js'
import { buildIntegrationRuntime } from './integration.js'
import { createIntegrationClientsResource } from './resources/integration-clients.js'
import { createIntegrationMetricsResource } from './resources/integration-metrics.js'
import { createImportJobsResource } from './resources/import-jobs.js'
import { createWebhookEndpointsResource } from './resources/webhook-endpoints.js'
import type { ClientOptions } from './types.js'
import type { ServiceCredential } from './shared/core/service-auth/client.js'

/** Explicit return type avoids TS7056 declaration serialization limit on `createProjectsOperatorClient`. */
export type ProjectsOperatorClient = ProjectsClient & {
  aiCatalogAdmin: ReturnType<typeof createAiCatalogAdminResource>
  guidanceAdmin: ReturnType<typeof createGuidanceAdminResource>
  integrationClients: ReturnType<typeof createIntegrationClientsResource>
  webhookEndpoints: ReturnType<typeof createWebhookEndpointsResource>
  importJobs: ReturnType<typeof createImportJobsResource>
  integrationMetrics: ReturnType<typeof createIntegrationMetricsResource>
}

/**
 * Operator access to Projects. Projects currently shares the service
 * credential route with service callers. The platform administration
 * resources ride the same service credential; an operator never holds an
 * integration token.
 */
export function createProjectsOperatorClient(
  options: ClientOptions & { credential: ServiceCredential }
): ProjectsOperatorClient {
  const adminRuntime = buildIntegrationRuntime({
    baseUrl: options.baseUrl,
    credential: options.credential,
    fetch: options.fetch,
    requestId: options.requestId,
  })

  const runtime = buildRuntime(options)
  return {
    ...createProjectsClient(options),
    aiCatalogAdmin: createAiCatalogAdminResource(runtime),
    guidanceAdmin: createGuidanceAdminResource(runtime),
    integrationClients: createIntegrationClientsResource(adminRuntime),
    webhookEndpoints: createWebhookEndpointsResource(adminRuntime),
    importJobs: createImportJobsResource(adminRuntime),
    integrationMetrics: createIntegrationMetricsResource(adminRuntime),
  }
}

export type ProjectsOperatorClientOptions = ClientOptions
