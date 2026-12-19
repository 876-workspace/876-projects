import type {
  DocsEndpointAudience,
  DocsMenuOperation,
} from '@876/projects/contracts'

/**
 * Reader labels for menu items (D06) and the audience of endpoint pages (D07).
 * Pure: the catalog computes them for existing and new pages alike, so fixing
 * a rule here fixes every Project without touching stored pages (D02).
 */

const HTTP_METHODS = new Set([
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
  'OPTIONS',
])

/** Path prefixes that name where a route is mounted, not what it is about. */
const MOUNT_PREFIXES = [
  /^v\d+\//,
  /^api\/(?=.)/,
  /^internal\/(?=.)/,
  /^organizations\/\{[^}/]+\}\/?/,
  /^projects\/\{[^}/]+\}\/(?=.)/,
  /^integration\/(?=.)/,
]

/** Resource segments whose title-cased form is not a reader's word (D06). */
const GROUP_TITLES: Record<string, string> = {
  auth: 'Sign-in',
  oauth: 'Sign-in',
  oidc: 'Sign-in',
}

export type ApiPath = {
  /** The resource segment, as written in the path (`webhook-endpoints`). */
  resource: string
  /** The segments after the resource. */
  rest: string[]
}

/** The resource of an API path and what follows it, after the mount prefixes. */
export function apiPathParts(path: string | null): ApiPath | null {
  if (!path) return null
  let rest = path.trim().replace(/^\/+/, '').replace(/\/+$/, '')
  for (let changed = true; changed;) {
    changed = false
    for (const prefix of MOUNT_PREFIXES) {
      const next = rest.replace(prefix, '')
      if (next !== rest) {
        rest = next
        changed = true
      }
    }
  }
  const [segment, ...after] = rest.split('/')
  if (!segment || isParam(segment)) return null
  const resource = segment.replace(/\.[a-z]+$/, '')
  return resource ? { resource, rest: after.filter(Boolean) } : null
}

function isParam(segment: string): boolean {
  return /^(?:\{[^}]+\}|:\w+)$/.test(segment)
}

function words(segment: string): string[] {
  return segment
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word) => word.toLowerCase())
}

/** Title Case of a resource segment, with reader words for mount names. */
export function apiGroupTitle(resource: string): string {
  const known = GROUP_TITLES[resource.toLowerCase()]
  if (known) return known
  return words(resource)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

/** A plural noun's singular, for the five standard operations. */
export function singular(word: string): string {
  const lower = word.toLowerCase()
  if (/(?:ss|us|is)$/.test(lower) || !lower.endsWith('s')) return word
  if (/ies$/.test(lower)) return word.slice(0, -3) + 'y'
  if (/(?:sses|uses|xes|ches|shes|zes)$/.test(lower)) return word.slice(0, -2)
  return word.slice(0, -1)
}

const AN_EXCEPTIONS = /^(?:hour|honest|heir)/
const A_EXCEPTIONS = /^(?:user|use|unit|uni|one|euro|usage)/

/** "a" or "an" by the noun's first sound. */
export function article(noun: string): string {
  const lower = noun.toLowerCase()
  if (AN_EXCEPTIONS.test(lower)) return 'an'
  if (A_EXCEPTIONS.test(lower)) return 'a'
  return /^[aeiou]/.test(lower) ? 'an' : 'a'
}

/**
 * The computed label of a standard operation (D06 step 2), and of a GET on a
 * named part of a resource ("Retrieve the guidance version", "List all auth
 * methods"). Null when the path says nothing a reader can use.
 */
export function standardOperationLabel(
  method: string | null,
  path: string | null,
  operation: DocsMenuOperation | null,
  /** The api-resource entity's name, when the page belongs to one. */
  resourceName?: string | null
): string | null {
  if (resourceName?.trim() && operation && operation !== 'object') {
    const named = resourceName.trim().toLowerCase().split(/\s+/)
    const last = named[named.length - 1]!
    const noun = [...named.slice(0, -1), singular(last)].join(' ')
    const plural = singular(last) === last ? `${noun}s` : named.join(' ')
    if (operation === 'search') return `Search ${plural}`
    return operation === 'list'
      ? `List all ${plural}`
      : `${operation.charAt(0).toUpperCase()}${operation.slice(1)} ${article(noun)} ${noun}`
  }
  const parts = apiPathParts(path)
  if (!parts) return null
  const resourceWords = words(parts.resource)
  if (!resourceWords.length) return null
  const plural = resourceWords.join(' ')
  const last = resourceWords[resourceWords.length - 1]!
  const noun = [...resourceWords.slice(0, -1), singular(last)].join(' ')
  const params = parts.rest.filter(isParam)
  const named = parts.rest.filter((segment) => !isParam(segment))
  if (operation === 'search' && named.length === 1) return `Search ${plural}`
  if (named.length === 0 && params.length <= 1) {
    switch (operation) {
      case 'create':
        return `Create ${article(noun)} ${noun}`
      case 'retrieve':
        return `Retrieve ${article(noun)} ${noun}`
      case 'update':
        return `Update ${article(noun)} ${noun}`
      case 'list':
        return `List all ${plural}`
      case 'delete':
        return `Delete ${article(noun)} ${noun}`
      default:
        return null
    }
  }
  if (method?.toUpperCase() !== 'GET' || named.length === 0) return null
  const lastNamed = named[named.length - 1]!
  if (!isParam(parts.rest[parts.rest.length - 1] ?? '')) {
    const phrase = [noun, ...named.flatMap(words)].join(' ')
    return singular(lastNamed) !== lastNamed && !/ss$/i.test(lastNamed)
      ? `List all ${phrase}`
      : `Retrieve the ${phrase}`
  }
  return null
}

const BANNED_WORDS =
  /\b(?:endpoints?|routes?|routers?|controllers?|handlers?|services?|evaluators?|bff|modules?|helpers?)\b/i
const FILE_NAME = /\b[\w-]+\.(?:[cm]?[jt]sx?|json|ya?ml|prisma|sql|md|toml)\b/i
const CODE_IDENTIFIER = /\b[a-z]+[A-Z]\w*\b|\b\w+_\w+\b|\w\(\)|\w+\.\w+\(/
const ALL_CAPS_WORD = /\b[A-Z]{2,}\b/
const HTTP_METHOD_WORD = /\b(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/
const PATH = /(?:^|\s)\/[\w{:]/

/** True when a title follows D06's title rules and can be a menu label. */
export function passesTitleRules(title: string): boolean {
  const trimmed = title.trim()
  return (
    trimmed.length > 0 &&
    trimmed.length <= 65 &&
    !HTTP_METHOD_WORD.test(trimmed) &&
    !PATH.test(trimmed) &&
    !FILE_NAME.test(trimmed) &&
    !CODE_IDENTIFIER.test(trimmed) &&
    !ALL_CAPS_WORD.test(trimmed) &&
    !BANNED_WORDS.test(trimmed)
  )
}

/** An OpenAPI summary as a label: no trailing full stop (D06 step 3). */
export function summaryLabel(
  summary: string | null | undefined
): string | null {
  const text = summary?.trim().replace(/\.+$/, '').trim()
  if (!text) return null
  const wordCount = text.split(/\s+/).length
  if (wordCount <= 6) return text
  const cut = text.split(/,|\s(?:visible to|for the|that|which)\s/)[0]?.trim()
  return cut || text
}

/** A sentence-cased phrase from a path's named segments, for review items. */
function pathPhrase(path: string): string {
  const parts = apiPathParts(path)
  const named = parts
    ? [parts.resource, ...parts.rest.filter((segment) => !isParam(segment))]
    : path.split('/').filter((segment) => segment && !isParam(segment))
  const text = named.flatMap(words).join(' ')
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : path
}

export type ApiLabel = {
  label: string
  /** True when no rule produced a reader label (D06 step 5). */
  review: boolean
}

/** The menu label of one API operation, in D06's order. */
export function apiOperationLabel(input: {
  sidebarLabel: string | null
  method: string | null
  path: string | null
  operation: DocsMenuOperation | null
  summary: string | null
  title: string
  /** True for one of several operations of a written page. */
  virtual: boolean
  /** The api-resource entity's name, when the page belongs to one. */
  resourceName?: string | null
}): ApiLabel {
  if (input.sidebarLabel && !input.virtual)
    return { label: input.sidebarLabel, review: false }
  const computed = standardOperationLabel(
    input.method,
    input.path,
    input.operation,
    input.resourceName
  )
  if (computed) return { label: computed, review: false }
  const summary = summaryLabel(input.summary)
  if (summary) return { label: summary, review: false }
  if (!input.virtual && passesTitleRules(input.title))
    return { label: input.title.trim(), review: false }
  return {
    label:
      input.virtual && input.path ? pathPhrase(input.path) : input.title.trim(),
    review: true,
  }
}

export type EndpointOperation = { method: string; path: string }

function list(value: unknown): string[] {
  if (Array.isArray(value))
    return value.filter(
      (entry): entry is string => typeof entry === 'string' && !!entry.trim()
    )
  if (typeof value === 'string')
    return value
      .split(/[\n,]+/)
      .map((entry) => entry.trim())
      .filter(Boolean)
  return []
}

/**
 * The method and path pairs an endpoint page documents: `fields.operations`
 * when present, else `method` and `path` (several when both list the same
 * number of entries).
 */
export function endpointOperations(
  fields: Record<string, unknown>
): EndpointOperation[] {
  if (Array.isArray(fields.operations)) {
    const pairs = fields.operations.flatMap((entry) => {
      if (!entry || typeof entry !== 'object') return []
      const record = entry as Record<string, unknown>
      return typeof record.method === 'string' &&
        typeof record.path === 'string'
        ? [
            {
              method: record.method.trim().toUpperCase(),
              path: record.path.trim(),
            },
          ]
        : []
    })
    if (pairs.length) return pairs
  }
  const methods = list(fields.method).map((method) => method.toUpperCase())
  const paths = list(fields.path)
  if (methods.length === 0 || paths.length === 0) return []
  if (paths.length === 1 && methods.length === 1)
    return [{ method: methods[0]!, path: paths[0]! }]
  if (paths.length === methods.length)
    return paths.map((path, index) => ({ method: methods[index]!, path }))
  if (methods.length === 1)
    return paths.map((path) => ({ method: methods[0]!, path }))
  return []
}

/** The anchor of one of several operations on a written page (D07). */
export function operationAnchor(method: string, path: string): string {
  const slug = path
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `op-${method.toLowerCase()}-${slug || 'root'}`
}

/** `METHOD path` with parameters made comparable, for OpenAPI membership. */
export function operationKey(method: string, path: string): string {
  const normalized = path
    .trim()
    .replace(/\/+$/, '')
    .replace(/\{[^}/]+\}/g, '{}')
    .replace(/:\w+/g, '{}')
  return `${method.toUpperCase()} ${normalized || '/'}`
}

export const WEB_APP_ROUTES = 'Web app routes'
export const INTERNAL_ROUTES = 'Internal routes'

export type EndpointPlacement = {
  audience: DocsEndpointAudience
  /** The For maintainers group of an internal page. */
  group: typeof WEB_APP_ROUTES | typeof INTERNAL_ROUTES | null
  /** True when the audience was guessed and Maintain should confirm it. */
  review: boolean
}

function anchorPaths(sourceAnchors: unknown): string[] {
  if (!Array.isArray(sourceAnchors)) return []
  return sourceAnchors.flatMap((anchor) =>
    anchor &&
    typeof anchor === 'object' &&
    typeof (anchor as { path?: unknown }).path === 'string'
      ? [(anchor as { path: string }).path]
      : []
  )
}

const WEB_APP_SOURCE = /(?:^|\/)(?:src\/)?app\/api\/|(?:^|\/)pages\/api\//
const MCP_PATH = /(?:^|\/)mcp(?:\/|$)/i

/**
 * Who can call an endpoint page (D07). A stored `audience` wins. Otherwise a
 * Next.js route (path under `/api/`, source under `app/api/`) is internal, in
 * Web app routes; the MCP transport is internal; an operation the OpenAPI
 * document lists is public and one it does not list is internal. Without an
 * OpenAPI document the page stays public, flagged for review.
 */
export function endpointPlacement(input: {
  fields: Record<string, unknown>
  sourceAnchors: unknown
  /** `operationKey`s of the Project's OpenAPI document, or null when it has none. */
  openApi: ReadonlySet<string> | null
}): EndpointPlacement {
  const operations = endpointOperations(input.fields)
  const paths = operations.length
    ? operations.map((operation) => operation.path)
    : list(input.fields.path)
  const sources = anchorPaths(input.sourceAnchors)
  const web =
    paths.some((path) => /^\/?api\//.test(path)) ||
    sources.some((path) => WEB_APP_SOURCE.test(path))
  const methods = list(input.fields.method).map((method) =>
    method.toUpperCase()
  )
  const transport =
    paths.some((path) => MCP_PATH.test(path)) ||
    methods.some((method) => !HTTP_METHODS.has(method.split(/\s+/)[0] ?? ''))
  const stored = input.fields.audience
  if (stored === 'public')
    return { audience: 'public', group: null, review: false }
  if (stored === 'internal')
    return {
      audience: 'internal',
      group: web ? WEB_APP_ROUTES : INTERNAL_ROUTES,
      review: false,
    }
  if (web) return { audience: 'internal', group: WEB_APP_ROUTES, review: false }
  if (transport)
    return { audience: 'internal', group: INTERNAL_ROUTES, review: false }
  if (input.openApi && operations.length) {
    const listed = operations.every((operation) =>
      input.openApi!.has(operationKey(operation.method, operation.path))
    )
    return listed
      ? { audience: 'public', group: null, review: false }
      : { audience: 'internal', group: INTERNAL_ROUTES, review: true }
  }
  return { audience: 'public', group: null, review: true }
}

/** An MCP tool's label: its title, or its description's first clause (D06). */
export function mcpToolLabel(
  name: string,
  description: string | null,
  title?: string | null
): string {
  if (title?.trim()) return title.trim()
  const clause = description?.split(/[.;:(]|\s[—–-]\s/)[0]?.trim()
  if (clause && clause.split(/\s+/).length <= 6) return clause
  const phrase = name.split(/[_-]+/).filter(Boolean).join(' ')
  return phrase ? phrase.charAt(0).toUpperCase() + phrase.slice(1) : name
}

/** An error's label: its title, or its code in sentence case (D06). */
export function errorLabel(code: string, title?: string | null): string {
  if (title?.trim()) return title.trim()
  const last = code.split('/').pop() ?? code
  const phrase = last
    .split(/[_\-.]+/)
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
  return phrase ? phrase.charAt(0).toUpperCase() + phrase.slice(1) : code
}
