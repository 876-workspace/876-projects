import type { OpenApiSnapshot } from '@876/projects/contracts'

import { INTEGRATION_OPERATIONS } from './integration.openapi.js'

/**
 * M17 OpenAPI snapshot collector. Maps the typed integration operation
 * registry to the operations snapshot the reference generator consumes.
 * Merge-time refresh (M18) feeds this snapshot to the API refresh
 * service; nothing here writes Docs.
 */
export function collectIntegrationOperationsSnapshot(): OpenApiSnapshot {
  return {
    title: 'Integration API',
    operations: INTEGRATION_OPERATIONS.map((operation) => ({
      operationId: operation.operationId,
      method: operation.method,
      path: operation.path,
      summary: operation.summary,
      scopes: [...operation.scopes],
    })),
  }
}
