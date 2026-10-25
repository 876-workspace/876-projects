import { resolveClientBaseUrl } from './shared/core/client/index.js'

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

const BaseUrlEnvKeys = [
  'NEXT_PUBLIC_PROJECTS_API_URL',
  'PROJECTS_API_URL',
  'NEXT_PUBLIC_PROJECTS_URL',
  'PROJECTS_URL',
] as const

function resolveBaseUrl(baseUrl?: string): string {
  const configured = resolveClientBaseUrl(baseUrl, BaseUrlEnvKeys)
  if (configured) return configured.replace(/\/$/, '')

  return 'http://localhost:4030'
}

export function buildIntegrationRuntime(
  options: IntegrationClientOptions
): IntegrationRuntime {
  return {
    baseUrl: resolveBaseUrl(options.baseUrl),
    credential: options.credential,
    token: options.token,
    fetch: options.fetch ?? globalThis.fetch.bind(globalThis),
    requestId: options.requestId,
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
export function create876ProjectsIntegrationClient(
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
  typeof create876ProjectsIntegrationClient
>
