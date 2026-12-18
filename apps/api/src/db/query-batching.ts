interface DataloaderOptions {
  batchBy?: (request: { transaction?: unknown }) => string | undefined
}

interface ClientInternals {
  _requestHandler?: { dataloader?: { options?: DataloaderOptions } }
}

/**
 * On Workers one isolate serves many requests, and Prisma batches queries from
 * the same tick into one run inside a single request, which cancels the other
 * requests as hung. Only queries outside a transaction stop batching.
 */
export function isolateQueryBatching<T>(client: T): T {
  if (globalThis.navigator?.userAgent !== 'Cloudflare-Workers') return client
  const options = (client as ClientInternals)._requestHandler?.dataloader
    ?.options
  const original = options?.batchBy
  if (!options || typeof original !== 'function') return client
  options.batchBy = (request) =>
    request?.transaction ? original(request) : undefined
  return client
}
