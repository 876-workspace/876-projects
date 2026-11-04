import type { OpenApiSnapshot } from '@876/projects/contracts'

import {
  INTEGRATION_OPERATIONS,
  buildIntegrationOpenApi,
} from './integration.openapi.js'

/**
 * M17 OpenAPI snapshot collector. Maps the typed integration operation
 * registry to the operations snapshot the reference generator consumes.
 * Merge-time refresh (M18) feeds this snapshot to the API refresh
 * service; nothing here writes Docs.
 */
export function collectIntegrationOperationsSnapshot(): OpenApiSnapshot {
  const document = buildIntegrationOpenApi()
  return {
    title: 'Integration API',
    document,
    operations: INTEGRATION_OPERATIONS.map((operation) => {
      const path = operation.path.replace(/:([a-zA-Z0-9_]+)/g, '{$1}')
      const contract = document.paths[path]![operation.method] as Record<
        string,
        unknown
      >
      return {
        operationId: operation.operationId,
        method: operation.method,
        path,
        summary: operation.summary,
        scopes: [...operation.scopes],
        parameters: contract.parameters,
        requestBody: contract.requestBody,
        responses: contract.responses,
        security: contract.security,
      }
    }),
  }
}
