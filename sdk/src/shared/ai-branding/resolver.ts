import { AI_BRAND_MANIFEST } from './manifest.js'
import type {
  AiBrandAssetMeta,
  AiBrandManifest,
  BrandResolution,
} from './types.js'

export function fallbackInitials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 0)
  const letters = words
    .slice(0, 2)
    .map((word) => word.slice(0, 1).toUpperCase())
  return letters.length > 0 ? letters.join('') : '?'
}

export function resolveBrandIcon(
  iconKey: string,
  manifest: AiBrandManifest = AI_BRAND_MANIFEST
): AiBrandAssetMeta | null {
  return manifest[iconKey] ?? null
}

export function isKnownDeliveryIcon(
  iconKey: string,
  manifest: AiBrandManifest = AI_BRAND_MANIFEST
): boolean {
  return resolveBrandIcon(iconKey, manifest) !== null
}

function assetResolution(meta: AiBrandAssetMeta): BrandResolution {
  return {
    kind: 'asset',
    iconKey: meta.iconKey,
    url: meta.url,
    monochrome: meta.monochrome,
  }
}

function initialsResolution(name: string): BrandResolution {
  return { kind: 'initials', initials: fallbackInitials(name) }
}

export function resolveModelBrand(
  {
    modelKey,
    providerKey,
    name,
  }: { modelKey?: string | null; providerKey?: string | null; name: string },
  manifest: AiBrandManifest = AI_BRAND_MANIFEST
): BrandResolution {
  const model = modelKey ? manifest[`models/${modelKey}`] : undefined
  if (model) return assetResolution(model)
  const provider = providerKey
    ? manifest[`providers/${providerKey}`]
    : undefined
  if (provider) return assetResolution(provider)
  return initialsResolution(name)
}

export function resolveHarnessBrand(
  {
    harnessKey,
    organizationKey,
    name,
  }: {
    harnessKey?: string | null
    organizationKey?: string | null
    name: string
  },
  manifest: AiBrandManifest = AI_BRAND_MANIFEST
): BrandResolution {
  const harness = harnessKey ? manifest[`harnesses/${harnessKey}`] : undefined
  if (harness) return assetResolution(harness)
  // A harness falls back to its own organization's mark only; never borrow an
  // unrelated provider logo for a harness without one.
  const organization = organizationKey
    ? manifest[`organizations/${organizationKey}`]
    : undefined
  if (organization) return assetResolution(organization)
  return initialsResolution(name)
}

export function resolveProviderBrand(
  { providerKey, name }: { providerKey?: string | null; name: string },
  manifest: AiBrandManifest = AI_BRAND_MANIFEST
): BrandResolution {
  const provider = providerKey
    ? manifest[`providers/${providerKey}`]
    : undefined
  if (provider) return assetResolution(provider)
  return initialsResolution(name)
}

export function resolveOrganizationBrand(
  { organizationKey, name }: { organizationKey?: string | null; name: string },
  manifest: AiBrandManifest = AI_BRAND_MANIFEST
): BrandResolution {
  const organization = organizationKey
    ? manifest[`organizations/${organizationKey}`]
    : undefined
  if (organization) return assetResolution(organization)
  return initialsResolution(name)
}
