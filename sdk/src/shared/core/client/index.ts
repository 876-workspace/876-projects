/**
 * `@876/core/client` — the shared runtime every 876 client package builds on.
 *
 * Client packages (`@876/admin` and future product clients)
 * compose resource factories over this runtime: base-URL/env resolution and
 * the JSON transport live here once; credential headers and error shaping
 * stay tier-specific.
 *
 * This module is intentionally a single file with no relative imports. It is
 * consumed as raw source through the package `exports` map, and is the one
 * multi-symbol core subpath imported by the auth client build — keeping it
 * self-contained avoids the `.js`-vs-extensionless resolution split
 * between Turbopack (source bundling) and `tsc --moduleResolution nodenext`.
 *
 * @module @876/core/client
 */

// ── Runtime primitives ──────────────────────────────────────────────────────

/**
 * Reads `process.env` defensively. Client packages are bundled into browser
 * and server builds; Next.js inlines `NODE_ENV` and `NEXT_PUBLIC_*` at build
 * time, and browser bundles may have no `process` global at all.
 */
export function readClientEnv(): Record<string, string | undefined> {
  return (
    (globalThis as { process?: { env?: Record<string, string | undefined> } })
      .process?.env ?? {}
  )
}

export const DEFAULT_DEVELOPMENT_API_BASE_URL = 'http://localhost:4000'
export const DEFAULT_PRODUCTION_API_BASE_URL =
  'https://eight76-api.onrender.com'

/**
 * Resolves a client base URL from an explicit option or ordered env keys.
 *
 * An explicit `baseUrl` always wins. Otherwise the first defined env var in
 * `envKeys` is used. Returns `undefined` when nothing matches so each tier
 * package decides its own fallback (dev localhost, request-time error, …).
 *
 * @param baseUrl - Explicit base URL passed to the client factory.
 * @param envKeys - Env var names to try, in tier-specific precedence order.
 * @returns The resolved base URL, or `undefined` when unconfigured.
 */
export function resolveClientBaseUrl(
  baseUrl: string | undefined,
  envKeys: readonly string[]
): string | undefined {
  if (baseUrl) return baseUrl

  const env = readClientEnv()
  for (const key of envKeys) {
    const value = env[key]
    if (value) return value
  }

  return undefined
}

/**
 * Resolves the 876 API URL with the platform production API as the final
 * production fallback. Local development still falls back to the local API
 * server when no env var is configured.
 */
export function resolve876ApiBaseUrl(
  baseUrl: string | undefined,
  envKeys: readonly string[]
): string {
  const configured = resolveClientBaseUrl(baseUrl, envKeys)
  if (configured) return configured

  return isProductionEnv()
    ? DEFAULT_PRODUCTION_API_BASE_URL
    : DEFAULT_DEVELOPMENT_API_BASE_URL
}

/** Returns whether the current build runs in production mode. */
export function isProductionEnv(): boolean {
  return readClientEnv().NODE_ENV === 'production'
}

/**
 * A resource factory: binds a tier runtime to a `<resource>.<verb>` method
 * group. Tier and product clients are composed from these — the client
 * factory creates one runtime and passes it to each resource factory it
 * includes, so a package's surface is exactly the set of factories it
 * composes (admin-only operations never exist in consumer packages).
 */
export {
  NETWORK_OFFLINE_ERROR,
  CLIENT_INVALID_RESPONSE_ERROR,
  requestApiResult,
  readApiResult,
  sendClientRequest,
  toCursorQuery,
  buildClientQuery,
  resolveClientUrl,
} from '../../../http.js'
export type {
  ResourceFactory,
  ClientHttpMethod,
  ClientTransport,
  ClientRequestInit,
  ClientRetryOptions,
  ClientHttpResult,
  ClientAppError,
  ClientApiResult,
  CursorPageParams,
} from '../../../http.js'
