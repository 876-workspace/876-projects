import { requireProjectsBaseUrl } from './base-url.js'
import { DEFAULT_SDK_CLIENT } from './runtime.js'

import {
  type IntegrationClientOptions,
  type IntegrationRuntime,
} from './integration-request.js'
import { createImportJobsResource } from './resources/import-jobs.js'
import { createIntegrationClientsResource } from './resources/integration-clients.js'
import { createIntegrationExportsResource } from './resources/integration-exports.js'
import { createIntegrationMetricsResource } from './resources/integration-metrics.js'
import { createWebhookEndpointsResource } from './resources/webhook-endpoints.js'

export type {
  IntegrationClientOptions,
  IntegrationRuntime,
} from './integration-request.js'
export * from './integration-schemas.js'

export function buildIntegrationRuntime(
  options: IntegrationClientOptions
): IntegrationRuntime {
  return {
    baseUrl: requireProjectsBaseUrl(options.baseUrl),
    credential: options.credential,
    token: options.token,
    fetch: options.fetch ?? globalThis.fetch.bind(globalThis),
    requestId: options.requestId,
    client: options.client ?? DEFAULT_SDK_CLIENT,
  }
}

/**
 * External integration access to Projects.
 *
 * Two credentials cover two route families: `token` (`<clientId>.<secret>`)
 * authorizes the `/v1/integration` family, while `credential` (the
 * first-party service credential for the `projects` audience) authorizes the
 * service-level import, export, metrics, and client-management routes. Each
 * resource documents the credential it sends.
 */
export function createProjectsIntegrationClient(
  options: IntegrationClientOptions
) {
  const runtime = buildIntegrationRuntime(options)
  return {
    integrationClients: createIntegrationClientsResource(runtime),
    webhookEndpoints: createWebhookEndpointsResource(runtime),
    importJobs: createImportJobsResource(runtime),
    exports: createIntegrationExportsResource(runtime),
    metrics: createIntegrationMetricsResource(runtime),
  }
}

export type ProjectsIntegrationClient = ReturnType<
  typeof createProjectsIntegrationClient
>
