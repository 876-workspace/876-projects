/**
 * URL scrubbing for not-found and public link pages (D06). While a not-found
 * state is on screen, or on any `/share/` or `/forms/` page, every analytics
 * event carries the route pattern in place of the address, so no id or token
 * leaves the browser.
 */
let activeRoutePattern: string | null = null

const URL_PROPERTIES = [
  '$current_url',
  '$pathname',
  '$referrer',
  '$initial_current_url',
  '$initial_pathname',
  '$initial_referrer',
  'current_url',
  'path',
  'referrer',
] as const

export const RESOURCE_NOT_FOUND_EVENT = 'resource_not_found_viewed'

/** Public pages whose address is a secret token: share links and public forms. */
const PUBLIC_LINK_PATTERNS = [
  ['/share', '/share/[token]'],
  ['/forms', '/forms/[token]'],
] as const

/** Set while a not-found state is mounted; clear with `null` on unmount. */
export function setScrubbedRoutePattern(pattern: string | null): void {
  activeRoutePattern = pattern
}

/** The pattern to report in place of the address, or null to leave URLs alone. */
export function scrubbedRoutePattern(pathname?: string): string | null {
  if (activeRoutePattern) return activeRoutePattern
  const path =
    pathname ?? (typeof window === 'undefined' ? '' : window.location.pathname)
  const match = PUBLIC_LINK_PATTERNS.find(
    ([prefix]) => path === prefix || path.startsWith(`${prefix}/`)
  )
  return match ? match[1] : null
}

/** Replace every URL property with the pattern. Returns a new object. */
export function scrubUrlProperties<T extends Record<string, unknown>>(
  properties: T,
  pattern: string
): T {
  const next: Record<string, unknown> = { ...properties }
  for (const key of URL_PROPERTIES) if (key in next) next[key] = pattern
  return next as T
}

/**
 * The route pattern for the current address: each segment that equals a route
 * param value becomes `[name]`. Unknown addresses (no params) report a fixed
 * pattern so a mistyped path never reaches analytics.
 */
export function routePatternFor(
  pathname: string | null,
  params: Record<string, string | string[] | undefined> | null
): string {
  const entries = Object.entries(params ?? {})
  if (!pathname || entries.length === 0) return '/[unknown]'
  const byValue = new Map<string, string>()
  for (const [name, value] of entries) {
    for (const part of Array.isArray(value) ? value : value ? [value] : [])
      byValue.set(part, Array.isArray(value) ? `[...${name}]` : `[${name}]`)
  }
  const segments = pathname.split('/').map((segment) => {
    let decoded = segment
    try {
      decoded = decodeURIComponent(segment)
    } catch {}
    return byValue.get(decoded) ?? byValue.get(segment) ?? segment
  })
  return (
    segments
      .filter((s, i) => !(s.startsWith('[...') && segments[i - 1] === s))
      .join('/') || '/'
  )
}

type Breadcrumb = { category?: string; data?: Record<string, unknown> }

/**
 * Sentry breadcrumbs on not-found and public link pages: navigation `from`/`to` and
 * request `url` become the route pattern, so no id or token is recorded.
 */
export function scrubBreadcrumbUrls<T extends Breadcrumb>(breadcrumb: T): T {
  const pattern = scrubbedRoutePattern()
  const data = breadcrumb.data
  if (!data) return breadcrumb
  const next: Record<string, unknown> = { ...data }
  for (const key of ['from', 'to', 'url'] as const) {
    const value = next[key]
    if (typeof value !== 'string') continue
    const path = value.replace(/^[a-z]+:\/\/[^/]+/i, '').split(/[?#]/)[0] ?? ''
    const target = pattern ?? scrubbedRoutePattern(path)
    if (target) next[key] = target
  }
  return { ...breadcrumb, data: next }
}
