import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { AiHarnessModel } from '@876/projects/ai-runtime'
import { describeApiError, type ApiErrorBody } from './api-error.js'
import { launchHarnessId } from './harness.js'

/** How long a fetched catalog is trusted before the next launch refreshes it. */
export const CATALOG_CACHE_TTL_MS = 24 * 60 * 60 * 1000
const PAGE_LIMIT = 100
const MAX_PAGES = 20

/** One launchable model for one harness, as the AI catalog describes it. */
export type CatalogModel = {
  harness: string
  /** Catalog model key; what a launch passes as `model`. */
  id: string
  rawModelIdentifier: string
  displayName: string | null
  /** Family or tier name taken from the key (`sol`, `terra`, `sonnet`), or null. */
  alias: string | null
  /** Numeric parts of the key, newest sorts last (`gpt-6.2-sol` is [6, 2]). */
  version: number[]
  status: AiHarnessModel['status']
  efforts: string[]
  lastSeenAt: number | null
}

type CatalogCache = {
  organizationId: string
  fetchedAt: number
  models: CatalogModel[]
}

type CatalogListResult = {
  data?: {
    data: AiHarnessModel[]
    has_more: boolean
  } | null
  error?: ApiErrorBody | null
}

/** The part of the Projects client this module needs. */
export type CatalogApi = {
  organizationId: string
  projects: {
    delivery: {
      catalog: {
        harnessModels(
          organizationId: string,
          query?: { limit?: number; startingAfter?: string; harness?: string }
        ): Promise<CatalogListResult>
      }
    }
  }
}

/**
 * Family alias and version from a model key: the last non-numeric word is the
 * family (`gpt-6.2-sol` → `sol`, `claude-sonnet-5-5` → `sonnet`); keys with a
 * single word (`gemini`) have none.
 */
export function parseModelKey(key: string): {
  alias: string | null
  version: number[]
} {
  const parts = key.toLowerCase().split('-')
  const words = parts.filter((part) => !/^\d+(\.\d+)*$/.test(part))
  const version = parts
    .filter((part) => /^\d+(\.\d+)*$/.test(part))
    .flatMap((part) => part.split('.').map(Number))
  return { alias: words.length > 1 ? words.at(-1)! : null, version }
}

function compareVersions(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0)
    if (diff) return diff
  }
  return 0
}

function newestFirst(a: CatalogModel, b: CatalogModel): number {
  return (
    compareVersions(b.version, a.version) ||
    (b.lastSeenAt ?? 0) - (a.lastSeenAt ?? 0) ||
    a.id.localeCompare(b.id)
  )
}

function toCatalogModel(binding: AiHarnessModel): CatalogModel {
  const effort = binding.optionDescriptors.find(
    (option) =>
      option.semanticKey === 'reasoning.effort' && option.type === 'select'
  )
  const efforts =
    effort?.type === 'select'
      ? effort.options.map((option) =>
          typeof option === 'string' ? option : option.value
        )
      : []
  return {
    harness: launchHarnessId(binding.harnessKey) ?? binding.harnessKey,
    id: binding.modelKey,
    rawModelIdentifier: binding.rawModelIdentifier,
    displayName: binding.displayName,
    ...parseModelKey(binding.modelKey),
    status: binding.status,
    efforts,
    lastSeenAt: binding.lastSeenAt,
  }
}

async function fetchCatalog(api: CatalogApi): Promise<CatalogModel[]> {
  const byKey = new Map<string, CatalogModel>()
  let startingAfter: string | undefined
  for (let page = 0; page < MAX_PAGES; page++) {
    const result = await api.projects.delivery.catalog.harnessModels(
      api.organizationId,
      { limit: PAGE_LIMIT, ...(startingAfter ? { startingAfter } : {}) }
    )
    if (result.error) throw new Error(describeApiError(result.error))
    if (!result.data) throw new Error('The AI catalog returned no data.')
    for (const binding of result.data.data) {
      const model = toCatalogModel(binding)
      byKey.set(`${model.harness}/${model.id}`, model)
    }
    const last = result.data.data.at(-1)
    if (!result.data.has_more || !last) break
    startingAfter = last.id
  }
  return [...byKey.values()]
}

export function catalogCachePath(homeDir: string): string {
  return join(homeDir, '.876', 'cache', 'ai-catalog-models.json')
}

async function readCache(
  homeDir: string,
  organizationId: string,
  now: number
): Promise<CatalogCache | null> {
  try {
    const cache = JSON.parse(
      await readFile(catalogCachePath(homeDir), 'utf8')
    ) as CatalogCache
    if (
      cache.organizationId !== organizationId ||
      !Array.isArray(cache.models) ||
      typeof cache.fetchedAt !== 'number' ||
      now - cache.fetchedAt > CATALOG_CACHE_TTL_MS
    )
      return null
    return cache
  } catch {
    return null
  }
}

async function writeCache(homeDir: string, cache: CatalogCache): Promise<void> {
  const path = catalogCachePath(homeDir)
  try {
    await mkdir(dirname(path), { recursive: true })
    const temp = `${path}.${process.pid}.tmp`
    await writeFile(temp, JSON.stringify(cache), { mode: 0o600 })
    await rename(temp, path)
  } catch {
    // A cache that cannot be written only costs one request on the next launch.
  }
}

export type LoadedCatalog = { models: CatalogModel[]; fromCache: boolean }

/**
 * The org's harness models. Served from the local cache for 24 hours; a
 * missing, expired or `refresh`ed cache fetches once and rewrites it.
 */
export async function loadCatalog(
  homeDir: string,
  api: CatalogApi,
  options: { refresh?: boolean; now?: number } = {}
): Promise<LoadedCatalog> {
  const now = options.now ?? Date.now()
  if (!options.refresh) {
    const cached = await readCache(homeDir, api.organizationId, now)
    if (cached) return { models: cached.models, fromCache: true }
  }
  const models = await fetchCatalog(api)
  await writeCache(homeDir, {
    organizationId: api.organizationId,
    fetchedAt: now,
    models,
  })
  return { models, fromCache: false }
}

const LAUNCHABLE: ReadonlySet<string> = new Set(['active', 'deprecated'])

/** Models a launch may use for a harness, newest first. */
export function launchableModels(
  models: CatalogModel[],
  harness: string
): CatalogModel[] {
  return models
    .filter(
      (model) => model.harness === harness && LAUNCHABLE.has(model.status)
    )
    .sort(newestFirst)
}

/**
 * Match a requested model against one harness: an exact key or raw identifier,
 * else a family alias, which picks the newest active model of that family.
 */
export function matchModel(
  models: CatalogModel[],
  harness: string,
  requested: string
): CatalogModel | null {
  const wanted = requested.trim().toLowerCase()
  const launchable = launchableModels(models, harness)
  const exact = launchable.find(
    (model) =>
      model.id.toLowerCase() === wanted ||
      model.rawModelIdentifier.toLowerCase() === wanted
  )
  if (exact) return exact
  return (
    launchable.find(
      (model) => model.alias === wanted && model.status === 'active'
    ) ?? null
  )
}

/** The plain error for an unknown or retired model, listing what is valid. */
export function unknownModelMessage(
  models: CatalogModel[],
  harness: string,
  requested: string
): string {
  const valid = launchableModels(models, harness)
  const retired = models.some(
    (model) =>
      model.harness === harness &&
      model.status === 'retired' &&
      (model.id === requested || model.rawModelIdentifier === requested)
  )
  const aliases = [
    ...new Set(
      valid
        .filter((model) => model.status === 'active' && model.alias)
        .map((model) => model.alias!)
    ),
  ]
  return [
    `${retired ? 'Model' : 'Unknown model'} "${requested}" ${retired ? 'is retired' : 'is not in the AI catalog'} for harness ${harness}. Nothing was launched.`,
    `Valid models: ${valid.map((model) => model.id).join(', ') || '(none)'}.`,
    ...(aliases.length ? [`Family aliases: ${aliases.join(', ')}.`] : []),
    'Run `eight76 models` to list them.',
  ].join(' ')
}

export type ModelResolution =
  { ok: true; model: string; note?: string } | { ok: false; error: string }

/**
 * Resolve `--model` or a profile's model before a launch reserves anything.
 * Passes the request through when there is nothing to check against: no
 * harness, an unreachable catalog, or a harness the catalog does not list.
 * A miss refreshes a cached catalog once before failing.
 */
export async function resolveLaunchModel(
  homeDir: string,
  api: CatalogApi,
  input: { harness?: string; model?: string }
): Promise<ModelResolution> {
  const { model } = input
  if (!model || !input.harness) return { ok: true, model: model ?? '' }
  const harness = launchHarnessId(input.harness) ?? input.harness
  let loaded: LoadedCatalog
  try {
    loaded = await loadCatalog(homeDir, api)
  } catch {
    return { ok: true, model }
  }
  let hit = matchModel(loaded.models, harness, model)
  if (!hit && loaded.fromCache) {
    try {
      loaded = await loadCatalog(homeDir, api, { refresh: true })
      hit = matchModel(loaded.models, harness, model)
    } catch {
      return { ok: true, model }
    }
  }
  if (hit)
    return {
      ok: true,
      model: hit.id,
      ...(hit.id !== model
        ? { note: `Model ${model} resolved to ${hit.id}.` }
        : {}),
    }
  if (!loaded.models.some((entry) => entry.harness === harness))
    return { ok: true, model }
  return {
    ok: false,
    error: unknownModelMessage(loaded.models, harness, model),
  }
}

type FamilyCache = {
  organizationId: string
  families: Record<string, { familyKey: string | null; at: number }>
}

export function modelFamilyCachePath(homeDir: string): string {
  return join(dirname(catalogCachePath(homeDir)), 'model-families.json')
}

/**
 * Family key for each model, from the catalog resolve endpoint. Answers are
 * kept on disk for 24 hours, so a launch asks the server only for models it
 * has not seen in that time. A failed lookup is not cached.
 */
export async function resolveModelFamilies(input: {
  homeDir: string
  organizationId: string
  models: readonly string[]
  /** `undefined` means the lookup failed; the answer is used once and not stored. */
  lookup: (model: string) => Promise<string | null | undefined>
  now?: number
}): Promise<Record<string, string | null>> {
  const now = input.now ?? Date.now()
  const path = modelFamilyCachePath(input.homeDir)
  let cache: FamilyCache = { organizationId: input.organizationId, families: {} }
  try {
    const stored = JSON.parse(await readFile(path, 'utf8')) as FamilyCache
    if (
      stored.organizationId === input.organizationId &&
      typeof stored.families === 'object' &&
      stored.families !== null
    )
      cache = stored
  } catch {
    // No usable cache: every model is looked up.
  }
  const result: Record<string, string | null> = {}
  let changed = false
  for (const model of input.models) {
    const hit = cache.families[model]
    if (hit && now - hit.at <= CATALOG_CACHE_TTL_MS) {
      result[model] = hit.familyKey
      continue
    }
    const familyKey = await input.lookup(model)
    result[model] = familyKey ?? null
    if (familyKey === undefined) continue
    cache.families[model] = { familyKey, at: now }
    changed = true
  }
  if (changed) {
    try {
      await mkdir(dirname(path), { recursive: true })
      const temp = `${path}.${process.pid}.tmp`
      await writeFile(temp, JSON.stringify(cache), { mode: 0o600 })
      await rename(temp, path)
    } catch {
      // A cache that cannot be written only costs requests on the next launch.
    }
  }
  return result
}
