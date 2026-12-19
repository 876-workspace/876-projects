import type { DocsContractEntity } from '@876/projects/contracts'
import { normalizeRoutePath } from './shared.js'

type Request = { method: string; path: string }

function requestOf(entity: DocsContractEntity): Request | null {
  const request = entity.details?.request as Partial<Request> | undefined
  return request?.method && request.path
    ? { method: request.method, path: request.path }
    : null
}

function endpointOf(entity: DocsContractEntity): Request | null {
  const method = entity.details?.method
  const path = entity.details?.path
  return typeof method === 'string' && typeof path === 'string'
    ? { method, path }
    : null
}

/**
 * Links each SDK method whose body sends a literal method and path to the
 * endpoint with that method and path (`implements`). An exact path wins;
 * otherwise one endpoint whose path ends with the request path (an SDK
 * base URL often holds the version prefix).
 */
export function linkImplementations(entities: DocsContractEntity[]): {
  entities: DocsContractEntity[]
  unmatched: { methods: string[]; endpoints: string[] }
} {
  const endpoints = entities
    .filter((entity) => entity.kind === 'api-endpoint')
    .map((entity) => ({ entity, route: endpointOf(entity) }))
    .filter(
      (entry): entry is { entity: DocsContractEntity; route: Request } =>
        entry.route !== null
    )
    .map((entry) => ({
      ...entry,
      shape: `${entry.route.method} ${normalizeRoutePath(entry.route.path)}`,
    }))
  const linkedEndpoints = new Set<string>()
  const unmatchedMethods: string[] = []
  const out = entities.map((entity) => {
    if (entity.kind !== 'sdk-method') return entity
    const request = requestOf(entity)
    if (!request) {
      unmatchedMethods.push(entity.key)
      return entity
    }
    const path = normalizeRoutePath(request.path)
    const shape = `${request.method} ${path}`
    let matches = endpoints.filter((endpoint) => endpoint.shape === shape)
    if (matches.length === 0 && path !== '/')
      matches = endpoints.filter(
        (endpoint) =>
          endpoint.route.method === request.method &&
          endpoint.shape.endsWith(path)
      )
    if (matches.length !== 1) {
      unmatchedMethods.push(entity.key)
      return entity
    }
    const target = matches[0]!.entity
    linkedEndpoints.add(target.key)
    return {
      ...entity,
      relations: [
        ...(entity.relations ?? []).filter(
          (relation) => relation.type !== 'implements'
        ),
        { type: 'implements' as const, toKey: target.key },
      ],
    }
  })
  return {
    entities: out,
    unmatched: {
      methods: unmatchedMethods,
      endpoints: endpoints
        .filter((endpoint) => !linkedEndpoints.has(endpoint.entity.key))
        .map((endpoint) => endpoint.entity.key),
    },
  }
}
