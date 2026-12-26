import { normalizeVendorKey, parseModelId } from './model-id.js'

/** The fields of a catalog model that a reported id is matched against. */
export interface CatalogModelIdentity {
  key: string
  aliases?: readonly string[]
  developerOrgKey?: string | null
  providerKey?: string | null
}

type Fold = (value: string) => string

const unique = (values: readonly string[]) => [...new Set(values)]

const only = <T>(matches: readonly T[]): T | null =>
  matches.length === 1 ? matches[0]! : null

const developerOf = (model: CatalogModelIdentity) => {
  const key = model.developerOrgKey ?? model.providerKey
  return key ? normalizeVendorKey(key) : null
}

/** The vendor segment written in the id itself; a family guess is not one. */
function writtenVendor(reported: string): string | null {
  const { routes, vendorKey } = parseModelId(reported)
  const segments = reported.trim().split('/').filter(Boolean)
  return segments.length - routes.length > 1 && vendorKey
    ? normalizeVendorKey(vendorKey)
    : null
}

/** True when the id names, in a prefix, the developer of this model. */
export function namesModelDeveloper(
  reportedId: string,
  model: CatalogModelIdentity
): boolean {
  const vendor = writtenVendor(reportedId)
  return vendor !== null && developerOf(model) === vendor
}

/**
 * The names a model answers to. A key that carries its developer's prefix, as
 * the importer gives a colliding name (`acme-foo-1`), also answers to the rest.
 */
function namesOf(model: CatalogModelIdentity): string[] {
  const developer = model.developerOrgKey ?? model.providerKey
  const prefix = developer ? `${developer}-` : null
  return [
    model.key,
    ...(prefix && model.key.startsWith(prefix)
      ? [model.key.slice(prefix.length)]
      : []),
    ...(model.aliases ?? []),
  ]
}

/**
 * The catalog model a reported id names, or null unless exactly one matches.
 * Recorded keys and aliases are tried first, then the id without its routes,
 * vendor and build. A `:variant` falls back to the plain model only when the
 * catalog lists no such variant. The reported id is never rewritten.
 */
export function findCatalogModel<T extends CatalogModelIdentity>(
  reportedId: string,
  models: readonly T[]
): T | null {
  const id = reportedId.trim()
  if (!id) return null
  const parsed = parseModelId(id)
  const segments = id.split('/').filter(Boolean)

  for (const exact of unique([
    id,
    segments.slice(parsed.routes.length).join('/'),
  ])) {
    const byKey = models.filter((model) => model.key === exact)
    if (byKey.length) return only(byKey)
    const byAlias = models.filter((model) => model.aliases?.includes(exact))
    if (byAlias.length) return only(byAlias)
  }

  let name = (segments.at(-1) ?? '').split(':')[0]!
  if (parsed.variant === 'free') name = name.replace(/-free$/i, '')
  // The parser lowercases the base; take it from the id to keep a bare id's case.
  const base = name.slice(0, parsed.baseModelId.length)
  const stems = unique([name, base].filter(Boolean))

  const vendor = writtenVendor(id)
  const sameVendor = vendor
    ? models.filter((model) => developerOf(model) === vendor)
    : []
  // A prefix the catalog knows no developer by says nothing about the model.
  const pool = sameVendor.length ? sameVendor : models

  // A bare id is matched by case; a prefixed one is spelled by its gateway.
  const lower: Fold = (value) =>
    segments.length > 1 ? value.toLowerCase() : value
  // Gateways write a version as `5.6` where the catalog key has `5-6`.
  const dashed: Fold = (value) => lower(value).replace(/(\d)\.(?=\d)/g, '$1-')

  if (parsed.variant) {
    for (const fold of [lower, dashed]) {
      const forms = new Set(
        stems.flatMap((stem) =>
          [':', '-'].map((join) => fold(`${stem}${join}${parsed.variant}`))
        )
      )
      const variants = pool.filter((model) =>
        namesOf(model).some((entry) =>
          forms.has(fold(entry.split('/').at(-1)!))
        )
      )
      if (variants.length) return only(variants)
    }
  }

  for (const stem of stems) {
    for (const fold of [lower, dashed]) {
      const wanted = fold(stem)
      const matches = pool.filter((model) =>
        namesOf(model).some((entry) => fold(entry) === wanted)
      )
      if (matches.length) return only(matches)
    }
  }
  return null
}
