import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { AiHarnessModel } from '@876/projects/ai-runtime'
import {
  findCatalogModel,
  parseModelId,
} from '@876/projects/shared/ai-branding/index'
import { describeApiError, type ApiErrorBody } from './api-error.js'
import { hostEnvironmentFromProcess, type HostEnvironment } from './env.js'
import { harnessDisplayName } from './harness.js'
import { launchHarnessId } from '@876/projects/ai-catalog/seed'
import { isValidModelToken } from './model-token.js'

/** How long a fetched catalog is trusted before the next launch refreshes it. */
export const CATALOG_CACHE_TTL_MS = 24 * 60 * 60 * 1000
/** How long a saved family answer may serve a launch that cannot ask Projects. */
export const KEPT_FAMILY_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000
const EFFORT_SUFFIX = /-(minimal|low|medium|high|xhigh|max)$/

/**
 * The name a catalog lookup uses. An effort suffix (`-high`, `-xhigh`) is not
 * part of the model, so the daemon and the recipe path ask for the name without it.
 */
export function catalogModelLookupName(model: string): string {
  return model.replace(EFFORT_SUFFIX, '')
}

/** One model's family, and whether the catalog actually answered. */
export type ModelFamilyStatus = {
  familyKey: string | null
  /** True when the lookup did not answer. A catalog that knows no family sets this false. */
  failed: boolean
}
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
        /** The API's lookup over every catalog model, bound to a tool or not. */
        model?(
          organizationId: string,
          key: string
        ): Promise<{ data?: object | null; error?: ApiErrorBody | null }>
      }
    }
  }
}

/**
 * Family alias and version from a model key: the last non-numeric word is the
 * family (`gpt-6.2-sol` → `sol`, `claude-sonnet-5-6` → `sonnet`); keys with a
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

/** One installed tool's own model list, as `resolveHarnessModels` reports it. */
export type ToolModelList = {
  harness: string
  models: readonly string[]
  /** Set when the tool's list marks a default. */
  defaultModel?: string | null
  installed?: boolean
}

/**
 * The one model check. The catalog supplies a match and aliases. It never
 * refuses. A model neither the catalog nor the named tool lists is passed
 * through with one warning.
 */
export type LaunchModelChoice =
  | {
      ok: true
      harness: string | undefined
      /** Catalog id, tool id, typed model, or the recorded default. Empty when nothing is recorded. */
      id: string
      rawModelIdentifier: string
      /** When true, do not pass a model flag. `id` is the recorded default or empty. */
      omitModelFlag: boolean
      warning?: string
      note?: string
    }
  | { ok: false; error: string }

function toolHasModel(tool: ToolModelList, model: string): string | undefined {
  const wanted = model.trim().toLowerCase()
  return tool.models.find((entry) => entry.toLowerCase() === wanted)
}

function retiredCatalogModel(
  models: readonly CatalogModel[],
  harness: string,
  requested: string
): boolean {
  const wanted = requested.trim().toLowerCase()
  return models.some(
    (model) =>
      model.harness === harness &&
      model.status === 'retired' &&
      (model.id.toLowerCase() === wanted ||
        model.rawModelIdentifier.toLowerCase() === wanted)
  )
}

/** A prefixed id of a model that some tool's catalog entry already names. */
function namesCatalogModel(
  models: readonly CatalogModel[],
  requested: string
): boolean {
  const byKey = new Map<string, string[]>()
  for (const model of models)
    byKey.set(model.id, [
      ...(byKey.get(model.id) ?? []),
      model.rawModelIdentifier,
    ])
  return Boolean(
    findCatalogModel(
      requested,
      [...byKey].map(([key, aliases]) => ({
        key,
        aliases,
        developerOrgKey: parseModelId(key).vendorKey,
      }))
    )
  )
}

function reportedModels(
  tools: readonly ToolModelList[],
  harness: string
): string {
  const tool = tools.find((entry) => entry.harness === harness)
  const models = tool?.models ?? []
  return models.length ? models.join(', ') : '(none)'
}

export function chooseLaunchModel(input: {
  catalog: readonly CatalogModel[]
  tools: readonly ToolModelList[]
  /** Installed tool ids named when a model matches none of them. */
  installedTools: readonly string[]
  /** Account-backed harnesses, preferred when a catalog model matches several tools. */
  preferredHarnesses?: readonly string[]
  harness?: string
  model?: string
}): LaunchModelChoice {
  const requested = input.model?.trim()
  if (requested && !isValidModelToken(requested))
    return { ok: false, error: `Invalid model "${input.model}".` }
  const harness = input.harness
    ? (launchHarnessId(input.harness) ?? input.harness)
    : undefined
  const preferred = new Set(input.preferredHarnesses ?? [])
  const installed = new Set([
    ...input.installedTools,
    ...input.tools
      .filter((tool) => tool.installed !== false)
      .map((tool) => tool.harness),
  ])

  if (harness) {
    if (!requested) {
      const tool = input.tools.find((entry) => entry.harness === harness)
      const recorded =
        tool?.defaultModel && isValidModelToken(tool.defaultModel)
          ? tool.defaultModel
          : ''
      return {
        ok: true,
        harness,
        id: recorded,
        rawModelIdentifier: recorded,
        omitModelFlag: true,
      }
    }
    const hit = matchModel([...input.catalog], harness, requested)
    if (hit)
      return {
        ok: true,
        harness: hit.harness,
        id: hit.id,
        rawModelIdentifier: hit.rawModelIdentifier,
        omitModelFlag: false,
        ...(hit.id !== requested
          ? { note: `Model ${requested} resolved to ${hit.id}.` }
          : {}),
      }
    const listed = toolHasModel(
      input.tools.find((entry) => entry.harness === harness) ?? {
        harness,
        models: [],
      },
      requested
    )
    if (listed)
      return {
        ok: true,
        harness,
        id: listed,
        rawModelIdentifier: listed,
        omitModelFlag: false,
      }
    const retired = retiredCatalogModel(input.catalog, harness, requested)
    const typed = {
      ok: true as const,
      harness,
      id: requested,
      rawModelIdentifier: requested,
      omitModelFlag: false,
    }
    // A gateway's own id still launches as typed; the catalog has the model.
    if (!retired && namesCatalogModel(input.catalog, requested)) return typed
    const reported = reportedModels(input.tools, harness)
    return {
      ...typed,
      warning: retired
        ? `Model "${requested}" is retired for harness ${harness}. Launching it as typed. Models ${harness} reports: ${reported}.`
        : `Model "${requested}" is not in the AI catalog or the models ${harness} reports. Launching it as typed. Models ${harness} reports: ${reported}.`,
    }
  }

  if (!requested)
    return {
      ok: true,
      harness: undefined,
      id: '',
      rawModelIdentifier: '',
      omitModelFlag: true,
    }

  const harnesses = [...new Set(input.catalog.map((entry) => entry.harness))]
  const matches = harnesses.flatMap((id) => {
    const hit = matchModel([...input.catalog], id, requested)
    return hit ? [hit] : []
  })
  if (matches.length) {
    const chosen =
      matches.find((hit) => preferred.has(hit.harness)) ??
      matches.find((hit) => installed.has(hit.harness)) ??
      matches[0]!
    return {
      ok: true,
      harness: chosen.harness,
      id: chosen.id,
      rawModelIdentifier: chosen.rawModelIdentifier,
      omitModelFlag: false,
      ...(chosen.id !== requested
        ? { note: `Model ${requested} resolved to ${chosen.id}.` }
        : {}),
    }
  }

  const holders = input.tools.filter(
    (tool) => tool.installed !== false && toolHasModel(tool, requested)
  )
  if (holders.length === 1) {
    const listed = toolHasModel(holders[0]!, requested)!
    return {
      ok: true,
      harness: holders[0]!.harness,
      id: listed,
      rawModelIdentifier: listed,
      omitModelFlag: false,
    }
  }
  if (holders.length > 1) {
    const names = holders.map((tool) => harnessDisplayName(tool.harness))
    return {
      ok: false,
      error: `Model "${requested}" is listed by more than one installed tool (${names.join(', ')}). Choose one with --harness.`,
    }
  }
  const names = [...installed].map((id) => harnessDisplayName(id))
  return {
    ok: false,
    error: `Unknown model "${requested}". Choose an installed tool with --harness. Installed tools: ${names.join(', ') || 'none'}.`,
  }
}

export type ModelResolution =
  | {
      ok: true
      model: string
      harness?: string
      note?: string
      warning?: string
      omitModelFlag?: boolean
    }
  | { ok: false; error: string }

type ToolProbe = {
  models: string[] | null
  defaultModel: string | null
}

async function probeToolModels(
  env: HostEnvironment,
  harness: string
): Promise<ToolProbe | null> {
  const id = launchHarnessId(harness)
  if (!id) return null
  const { resolveHarnessModels, readHarnessDefaultModel } =
    await import('./daemon/preflight.js')
  if (typeof resolveHarnessModels !== 'function') return null
  const models = await resolveHarnessModels(id, undefined, env)
  const defaultModel =
    typeof readHarnessDefaultModel === 'function'
      ? await readHarnessDefaultModel(id, undefined, env)
      : null
  return { models, defaultModel }
}

async function installedHarnessIds(env: HostEnvironment): Promise<string[]> {
  const [{ findBinary }, { HARNESS_LAUNCH_PROFILES }] = await Promise.all([
    import('./harnesses/shared.js'),
    import('@876/projects/ai-catalog/seed'),
  ])
  const found: string[] = []
  for (const [id, profile] of Object.entries(HARNESS_LAUNCH_PROFILES)) {
    if (await findBinary(env, profile.binaries)) found.push(id)
  }
  return found
}

async function preferredHarnessIds(homeDir: string): Promise<string[]> {
  const { readAccountsConfig } = await import('./daemon/accounts.js')
  if (typeof readAccountsConfig !== 'function') return []
  const accounts = await readAccountsConfig(homeDir).catch(() => null)
  if (!accounts) return []
  return [
    ...new Set(
      Object.values(accounts.instances)
        .map((instance) => launchHarnessId(instance.harness))
        .filter((id): id is NonNullable<typeof id> => Boolean(id))
    ),
  ]
}

/**
 * Catalog plus the named tool's own list. Used by `resolveLaunchModel`,
 * `resolveRecipeModel` and the offline launch.
 */
export async function resolveCheckedLaunchModel(
  homeDir: string,
  api: CatalogApi,
  input: { harness?: string; model?: string },
  options: {
    refresh?: boolean
    env?: HostEnvironment
    /** `cache` reads the on-disk catalog and does not fetch. Offline launch uses it. */
    source?: 'cache' | 'network'
  } = {}
): Promise<LaunchModelChoice> {
  const requested = input.model?.trim()
  if (requested && !isValidModelToken(requested))
    return { ok: false, error: `Invalid model "${input.model}".` }
  if (!requested && !input.harness)
    return {
      ok: true,
      harness: undefined,
      id: '',
      rawModelIdentifier: '',
      omitModelFlag: true,
    }
  const env =
    options.env ?? hostEnvironmentFromProcess({ ...process.env, HOME: homeDir })
  let loaded: LoadedCatalog
  let unreachable = false
  if (options.source === 'cache') {
    loaded = {
      models: await readCachedCatalogModels(homeDir),
      fromCache: true,
    }
  } else {
    try {
      loaded = await loadCatalog(homeDir, api, {
        ...(options.refresh ? { refresh: true } : {}),
      })
    } catch {
      unreachable = true
      loaded = { models: [], fromCache: false }
    }
  }
  const harness = input.harness
    ? (launchHarnessId(input.harness) ?? input.harness)
    : undefined
  if (
    options.source !== 'cache' &&
    !unreachable &&
    requested &&
    harness &&
    !matchModel(loaded.models, harness, requested) &&
    loaded.fromCache &&
    !options.refresh
  ) {
    try {
      loaded = await loadCatalog(homeDir, api, { refresh: true })
    } catch {
      unreachable = true
    }
  }
  // A catalog that cannot be read must not be described as missing the model,
  // and a launch must not wait on the tool's own list to learn that.
  if (unreachable && requested && harness)
    return {
      ok: true,
      harness,
      id: requested,
      rawModelIdentifier: requested,
      omitModelFlag: false,
    }
  const catalogHit = Boolean(
    requested &&
    (harness
      ? matchModel(loaded.models, harness, requested)
      : [...new Set(loaded.models.map((entry) => entry.harness))].some((id) =>
          matchModel(loaded.models, id, requested)
        ))
  )
  const needTools = Boolean(
    (harness && !requested) || (requested && !catalogHit)
  )
  const needNames = Boolean(requested && !harness)
  const installed = needNames
    ? await installedHarnessIds(env).catch(() => [] as string[])
    : []
  const preferred =
    needNames || needTools
      ? await preferredHarnessIds(homeDir).catch(() => [] as string[])
      : []
  const tools: ToolModelList[] = []
  if (needTools) {
    const targets = harness
      ? [harness]
      : [...new Set([...installed, ...preferred])]
    for (const id of targets) {
      const probed = await probeToolModels(env, id).catch(() => null)
      if (!probed) continue
      tools.push({
        harness: launchHarnessId(id) ?? id,
        models: probed.models ?? [],
        defaultModel: probed.defaultModel,
        installed: true,
      })
    }
  }
  const choice = chooseLaunchModel({
    catalog: loaded.models,
    tools,
    installedTools: installed,
    preferredHarnesses: preferred,
    ...(harness ? { harness } : {}),
    ...(requested ? { model: requested } : {}),
  })
  if (
    !choice.ok ||
    !choice.warning ||
    !requested ||
    !harness ||
    options.source === 'cache' ||
    retiredCatalogModel(loaded.models, harness, requested)
  )
    return choice
  // The harness bindings are not the whole catalog, so ask it before warning.
  const known = await api.projects.delivery.catalog
    .model?.(api.organizationId, requested)
    .catch(() => null)
  if (!known?.data) return choice
  const quiet = { ...choice }
  delete quiet.warning
  return quiet
}

/**
 * Resolve `--model` or a profile's model before a launch reserves anything.
 * A named tool keeps a model the catalog lacks, with one warning when the
 * tool does not list it either. A miss refreshes a cached catalog once.
 */
export async function resolveLaunchModel(
  homeDir: string,
  api: CatalogApi,
  input: { harness?: string; model?: string }
): Promise<ModelResolution> {
  const decision = await resolveCheckedLaunchModel(homeDir, api, input)
  if (!decision.ok) return decision
  return {
    ok: true,
    model: decision.omitModelFlag ? '' : decision.id,
    ...(decision.harness ? { harness: decision.harness } : {}),
    ...(decision.note ? { note: decision.note } : {}),
    ...(decision.warning ? { warning: decision.warning } : {}),
    ...(decision.omitModelFlag ? { omitModelFlag: true } : {}),
  }
}

/** The on-disk catalog, if a launch cached one. An offline launch reads this and does not fetch. */
export async function readCachedCatalogModels(
  homeDir: string
): Promise<CatalogModel[]> {
  try {
    const cache = JSON.parse(
      await readFile(catalogCachePath(homeDir), 'utf8')
    ) as CatalogCache
    return Array.isArray(cache.models) ? cache.models : []
  } catch {
    return []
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
}): Promise<Record<string, ModelFamilyStatus>> {
  const now = input.now ?? Date.now()
  const path = modelFamilyCachePath(input.homeDir)
  let cache: FamilyCache = {
    organizationId: input.organizationId,
    families: {},
  }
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
  const result: Record<string, ModelFamilyStatus> = {}
  let changed = false
  for (const model of input.models) {
    const hit = cache.families[model]
    if (hit && now - hit.at <= CATALOG_CACHE_TTL_MS) {
      result[model] = { familyKey: hit.familyKey, failed: false }
      continue
    }
    const familyKey = await input.lookup(model)
    if (familyKey === undefined) {
      result[model] = { familyKey: null, failed: true }
      continue
    }
    result[model] = { familyKey, failed: false }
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

/**
 * Families kept from a successful catalog read, for a launch that cannot ask
 * Projects. A fresh answer is at most 7 days old. A broken file, a file of
 * another organization, or a file whose answers are all older than that is
 * none: `problem` says which.
 */
export async function readKeptModelFamilies(input: {
  homeDir: string
  organizationId: string
  now?: number
  maxAgeMs?: number
}): Promise<{
  families: Record<string, ModelFamilyStatus>
  problem: string | null
}> {
  const now = input.now ?? Date.now()
  const maxAge = input.maxAgeMs ?? KEPT_FAMILY_MAX_AGE_MS
  const path = modelFamilyCachePath(input.homeDir)
  let stored: FamilyCache
  try {
    stored = JSON.parse(await readFile(path, 'utf8')) as FamilyCache
  } catch (error) {
    const missing =
      error instanceof Error &&
      'code' in error &&
      (error as { code?: string }).code === 'ENOENT'
    return {
      families: {},
      problem: missing ? null : 'Saved model families could not be read.',
    }
  }
  if (
    !stored ||
    typeof stored !== 'object' ||
    typeof stored.organizationId !== 'string' ||
    !stored.families ||
    typeof stored.families !== 'object'
  ) {
    return { families: {}, problem: 'Saved model families could not be read.' }
  }
  if (stored.organizationId !== input.organizationId) {
    return {
      families: {},
      problem: `Saved model families belong to ${stored.organizationId}, not ${input.organizationId}.`,
    }
  }
  const families: Record<string, ModelFamilyStatus> = {}
  let seen = 0
  for (const [model, hit] of Object.entries(stored.families)) {
    if (!hit || typeof hit.at !== 'number') continue
    seen += 1
    if (now - hit.at > maxAge) continue
    if (typeof hit.familyKey !== 'string' && hit.familyKey !== null) continue
    families[model] = { familyKey: hit.familyKey, failed: false }
  }
  if (seen > 0 && Object.keys(families).length === 0) {
    return {
      families: {},
      problem: 'Saved model families are older than 7 days.',
    }
  }
  return { families, problem: null }
}
