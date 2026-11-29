import {
  providerSelections,
  initializeProviderConfiguration,
  resetProviderConfigurationForTest,
} from '../configuration/providers.js'
import type { ProjectsProviders } from '@876/projects/providers'
import type { ProjectsError } from '../http/errors.js'
import {
  HOSTED_PROVIDER_PACKAGE,
  loadHostedProviders,
  type HostedProviderLoader,
} from './hosted-package.js'
import { entitlementsLocal } from './entitlements/local.js'
import { identityLocal } from './identity/local.js'
import { flagsLocal } from './flags/local.js'
import { storageLocal } from './storage/local.js'
import { storageS3 } from './storage/s3.js'
import { billingLocal } from './billing/local.js'
import { workLocal } from './work/local.js'
import { timeLocal } from './time/local.js'
import { runtimeFeaturesLocal } from './runtime-features/local.js'
import { preferencePolicyLocal } from './preference-policy/local.js'

type ProviderMap = ProjectsProviders<ProjectsError>
type Key = keyof ProviderMap
type Override = Partial<ProviderMap>
const locals = (): ProviderMap => ({
  entitlements: entitlementsLocal,
  identity: identityLocal,
  flags: flagsLocal,
  storage: storageLocal,
  billing: billingLocal,
  work: workLocal,
  time: timeLocal,
  runtimeFeatures: runtimeFeaturesLocal,
  preferencePolicy: preferencePolicyLocal,
})
let overrides: Override = {}
let hosted: Partial<ProviderMap> = {}
const resolved = new Map<Key, ProviderMap[Key]>()

/**
 * Validate the selection and, when any capability selects 876, load the
 * installed private provider package. Both production entrypoints await this
 * before serving, so a missing or incompatible package or missing
 * configuration stops startup.
 */
export async function initializeProviders(
  env: Record<string, string | undefined> = process.env,
  load?: HostedProviderLoader
): Promise<void> {
  const selection = initializeProviderConfiguration(env)
  const selectedHosted = (Object.keys(selection) as Key[]).filter(
    (key) => selection[key] === '876'
  )
  hosted = selectedHosted.length
    ? await loadHostedProviders(selectedHosted, load)
    : {}
  resolved.clear()
  for (const key of Object.keys(selection) as Key[]) get(key)
}

function get<K extends Key>(key: K): ProviderMap[K] {
  if (overrides[key]) return overrides[key] as ProviderMap[K]
  const existing = resolved.get(key)
  if (existing) return existing as ProviderMap[K]
  const selected = providerSelections()[key]
  if (selected === '876' && !hosted[key])
    throw new Error(
      `${key} provider "876" is not loaded: await initializeProviders() before serving (${HOSTED_PROVIDER_PACKAGE}).`
    )
  const provider = (
    selected === '876'
      ? hosted[key]
      : key === 'storage' && selected === 's3'
        ? storageS3
        : locals()[key]
  ) as ProviderMap[K]
  resolved.set(key, provider)
  return provider
}

export const providers = {
  get entitlements() {
    return get('entitlements')
  },
  get identity() {
    return get('identity')
  },
  get flags() {
    return get('flags')
  },
  get storage() {
    return get('storage')
  },
  get billing() {
    return get('billing')
  },
  get work() {
    return get('work')
  },
  get time() {
    return get('time')
  },
  get runtimeFeatures() {
    return get('runtimeFeatures')
  },
  get preferencePolicy() {
    return get('preferencePolicy')
  },
}

/** Test-only registry override. Passing no argument clears overrides and cached resolutions. */
export function setProvidersForTest(value?: Override): void {
  overrides = value ?? {}
  hosted = {}
  resolved.clear()
  resetProviderConfigurationForTest()
}
