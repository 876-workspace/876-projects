export const AI_BRAND_CATEGORIES = [
  'providers',
  'models',
  'harnesses',
  'organizations',
] as const

export type AiBrandCategory = (typeof AI_BRAND_CATEGORIES)[number]

export type AiBrandAssetSource =
  'official' | 'models-dev' | 'lobe-icons' | 'simple-icons' | 'manual'

export interface AiBrandAssetMeta {
  /** Catalogue key, e.g. `providers/anthropic`. */
  iconKey: string
  category: AiBrandCategory
  /** Path relative to `assets/`, e.g. `providers/anthropic.svg`. */
  file: string
  /** Served public URL, e.g. `/providers/anthropic.svg`. */
  url: string
  /** Single-colour mark that needs inversion on dark theme. */
  monochrome: boolean
  source: AiBrandAssetSource
  sourceUrl?: string
  license?: string
  /** ISO date the asset was last verified against its source. */
  verifiedAt?: string
}

export type AiBrandManifest = Record<string, AiBrandAssetMeta>

export interface ProviderEntry {
  key: string
  name: string
  iconKey: string
}
export interface HarnessEntry {
  key: string
  name: string
  iconKey: string | null
}
export interface ModelFamily {
  key: string
  name: string
  providerKey: string
  pattern: RegExp
  logo?: string
}
export interface AiIdentity {
  harness: HarnessEntry
  model: {
    key: string
    name: string
    iconKey: string | null
    providerKey: string | null
  }
  role: string | null
  unresolved: boolean
}

export type BrandResolution =
  | {
      kind: 'asset'
      iconKey: string
      url: string
      monochrome: boolean
    }
  | { kind: 'initials'; initials: string }
