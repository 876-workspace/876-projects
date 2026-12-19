import type { DocsUnitKind } from '@876/projects/contracts'

/**
 * The four documentation layers per project (D04, spec §1).
 *
 * `sdk/src/docs-templates.ts` currently defines 12 `DOCS_SET_KEYS` and does not
 * yet carry `operations` or layer metadata, so the reader maps all 12 current
 * sets plus forward-compatible `operations` here.
 */
export const DOCS_LAYERS = [
  'guides',
  'reference',
  'internals',
  'operations',
] as const

export type DocsLayerKey = (typeof DOCS_LAYERS)[number]

/** Reader mode controlled by the "Using it / How it's built" toggle (D04, spec §5.4). */
export type DocsLayerMode = 'using' | 'built'

export const DOCS_LAYER_MODE_STORAGE_KEY = 'docs.layerMode'
export const DOCS_LAYER_MODE_QUERY_PARAM = 'view'
export const DOCS_LAYER_MODE_QUERY_VALUE = 'built'

export type DocsLayerMeta = {
  key: DocsLayerKey
  label: 'Guides' | 'Reference' | 'Internals' | 'Operations'
  /** Doc set keys belonging to this layer (in reading order). */
  setKeys: readonly string[]
  /** Whether this layer appears in navigation during "Using it" mode. */
  visibleInUsingMode: boolean
}

export const DOCS_LAYER_DEFINITIONS: readonly DocsLayerMeta[] = [
  {
    key: 'guides',
    label: 'Guides',
    setKeys: ['overview', 'get-started', 'guides', 'knowledge-base'],
    visibleInUsingMode: true,
  },
  {
    key: 'reference',
    label: 'Reference',
    setKeys: [
      'api-reference',
      'sdk-reference',
      'error-reference',
      'cli-reference',
      'mcp-tools',
    ],
    visibleInUsingMode: true,
  },
  {
    key: 'internals',
    label: 'Internals',
    setKeys: ['internals'],
    visibleInUsingMode: false,
  },
  {
    key: 'operations',
    label: 'Operations',
    setKeys: ['operations', 'configuration', 'metrics', 'changelog'],
    visibleInUsingMode: true,
  },
] as const

const LAYER_BY_SET_KEY = new Map<string, DocsLayerKey>(
  DOCS_LAYER_DEFINITIONS.flatMap((layer) =>
    layer.setKeys.map((setKey) => [setKey, layer.key] as const)
  )
)

const LAYER_META_BY_KEY = new Map<DocsLayerKey, DocsLayerMeta>(
  DOCS_LAYER_DEFINITIONS.map((layer) => [layer.key, layer] as const)
)

const REFERENCE_UNIT_KINDS = new Set<string>([
  'endpoint',
  'sdk-resource',
  'sdk-method',
  'component',
  'event',
  'error',
  'cli-command',
  'mcp-tool-registry',
])

const INTERNALS_UNIT_KINDS = new Set<string>([
  'symbol',
  'module',
  'workflow',
  'business-rule',
  'permissions',
  'decision',
  'architecture',
])

const OPERATIONS_UNIT_KINDS = new Set<string>([
  'runbook',
  'job',
  'integration',
  'config',
  'metric',
  'analytics-report',
])

/** Maps a doc set key to its D04 layer (defaults unknown sets to `guides`). */
export function layerForDocSet(setKey: string): DocsLayerKey {
  return LAYER_BY_SET_KEY.get(setKey) ?? 'guides'
}

/** Maps a docs unit kind to its D04 layer when placement metadata is absent. */
export function layerForUnitKind(
  kind: DocsUnitKind | string | null | undefined
): DocsLayerKey {
  if (!kind) return 'guides'
  if (INTERNALS_UNIT_KINDS.has(kind)) return 'internals'
  if (OPERATIONS_UNIT_KINDS.has(kind)) return 'operations'
  if (REFERENCE_UNIT_KINDS.has(kind)) return 'reference'
  return 'guides'
}

export function docsLayerMeta(layer: DocsLayerKey): DocsLayerMeta {
  return LAYER_META_BY_KEY.get(layer) ?? DOCS_LAYER_DEFINITIONS[0]!
}

/**
 * Whether a doc set is shown in navigation for the active layer mode (spec §1).
 * `Internals` stays hidden in "Using it" mode unless the viewer is currently on
 * that set directly.
 */
export function isSetVisibleInLayerMode(
  setKey: string,
  mode: DocsLayerMode,
  activeSetKey?: string | null
): boolean {
  const layer = layerForDocSet(setKey)
  if (layer !== 'internals') return true
  if (mode === 'built') return true
  return activeSetKey !== undefined && activeSetKey !== null && activeSetKey === setKey
}

export type DocsLayerGroup<T> = {
  key: DocsLayerKey
  label: DocsLayerMeta['label']
  items: T[]
}

/**
 * Groups doc sets into the four D04 layers in canonical order
 * (`Guides`, `Reference`, `Internals`, `Operations`), respecting layer mode
 * gating for `Internals`.
 */
export function groupSetsByLayer<T extends { key: string; layerKey?: string }>(
  sets: readonly T[],
  options: {
    mode?: DocsLayerMode
    activeSetKey?: string | null
  } = {}
): DocsLayerGroup<T>[] {
  const mode = options.mode ?? 'using'
  const activeSetKey = options.activeSetKey ?? null
  const buckets = new Map<DocsLayerKey, T[]>(
    DOCS_LAYERS.map((layer) => [layer, []])
  )
  for (const set of sets) {
    const setKey = set.layerKey ?? set.key
    if (!isSetVisibleInLayerMode(setKey, mode, activeSetKey)) continue
    const layer = layerForDocSet(setKey)
    buckets.get(layer)!.push(set)
  }
  const groups: DocsLayerGroup<T>[] = []
  for (const def of DOCS_LAYER_DEFINITIONS) {
    const items = buckets.get(def.key) ?? []
    if (items.length > 0) {
      groups.push({ key: def.key, label: def.label, items })
    }
  }
  return groups
}

/** Parses a `?view=` query parameter into a valid `DocsLayerMode`, or `null`. */
export function parseDocsLayerModeParam(
  value: string | readonly string[] | null | undefined
): DocsLayerMode | null {
  const raw = Array.isArray(value) ? value[0] : value
  if (raw === DOCS_LAYER_MODE_QUERY_VALUE) return 'built'
  if (raw === 'using') return 'using'
  return null
}

/**
 * Applies the active layer mode to an internal docs href (spec §5.4):
 * appends `?view=built` in `'built'` mode and strips `view` in `'using'` mode,
 * preserving relative paths, existing query parameters (`?lang=`), and `#hash`.
 */
export function withLayerModeHref(href: string, mode: DocsLayerMode): string {
  if (!href || href.startsWith('#')) return href
  // Do not rewrite external or protocol-relative URLs.
  if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//')) return href
  if (!href.startsWith('/')) {
    const match = /^([^?#]*)(?:\?([^#]*))?(#.*)?$/.exec(href)
    if (!match) return href
    const [, pathPart = '', queryPart = '', hashPart = ''] = match
    const params = new URLSearchParams(queryPart)
    if (mode === 'built') {
      params.set(DOCS_LAYER_MODE_QUERY_PARAM, DOCS_LAYER_MODE_QUERY_VALUE)
    } else {
      params.delete(DOCS_LAYER_MODE_QUERY_PARAM)
    }
    const nextQuery = params.toString()
    return `${pathPart}${nextQuery ? `?${nextQuery}` : ''}${hashPart}`
  }
  try {
    const base = 'https://docs.local'
    const url = new URL(href, base)
    if (mode === 'built') {
      url.searchParams.set(
        DOCS_LAYER_MODE_QUERY_PARAM,
        DOCS_LAYER_MODE_QUERY_VALUE
      )
    } else {
      url.searchParams.delete(DOCS_LAYER_MODE_QUERY_PARAM)
    }
    const search = url.search
    return `${url.pathname}${search}${url.hash}`
  } catch {
    return href
  }
}
