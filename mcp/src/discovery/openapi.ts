import type { DocsContractEntity } from '@876/projects/contracts'
import { collectOpenApi } from '../docs-collectors.js'
import { endpointEntities } from './express-routes.js'
import { readSource } from './shared.js'

export const OPENAPI_ADAPTER = 'openapi'

/** Endpoints from an OpenAPI file, such as one a FastAPI service exports (D07). */
export async function openApiEntities(input: {
  root: string
  container: string
  file: string
}): Promise<DocsContractEntity[]> {
  const text = await readSource(input.root, input.file)
  if (!text) throw new Error(`${input.file}: cannot read the OpenAPI file.`)
  const snapshot = collectOpenApi(text, !input.file.endsWith('.json'))
  return endpointEntities({
    container: input.container,
    adapter: OPENAPI_ADAPTER,
    routes: snapshot.operations.map((operation) => ({
      method: operation.method.toUpperCase(),
      path: operation.path,
      source: input.file,
      details: {
        framework: 'openapi',
        ...(operation.operationId
          ? { operationId: operation.operationId }
          : {}),
        ...(operation.summary ? { summary: operation.summary } : {}),
      },
    })),
  })
}
