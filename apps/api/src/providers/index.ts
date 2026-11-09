import {
  ProviderConfigurationError,
  parseProviderSelections,
  providerSelections,
  initializeProviderConfiguration,
  resetProviderConfigurationForTest,
} from '../configuration/providers.js'
import type {
  EntitlementsProvider,
  IdentityProvider,
  FlagsProvider,
  StorageProvider,
  BillingProvider,
  TimeProvider,
  RuntimeFeaturesProvider,
  PreferencePolicyProvider,
} from '@876/projects/providers'
import type { WorkProvider } from './work/types.js'
import {
  createHostedProviders,
  hostedProvidersInstalled,
} from './hosted-compose.js'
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

type ProviderMap = {
  identity: IdentityProvider
  entitlements: EntitlementsProvider
  flags: FlagsProvider
  storage: StorageProvider
  billing: BillingProvider
  work: WorkProvider
  time: TimeProvider
  runtimeFeatures: RuntimeFeaturesProvider
  preferencePolicy: PreferencePolicyProvider
}
type Key = keyof ProviderMap
type Override = Partial<ProviderMap>
const defaults = (): ProviderMap => createHostedProviders()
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
const resolved = new Map<Key, ProviderMap[Key]>()
export function initializeProviders(
  env: Record<string, string | undefined> = process.env
): void {
  const requested = parseProviderSelections(env)
  if (!hostedProvidersInstalled) {
    const hosted = Object.keys(requested).filter(
      (key) => requested[key as Key] === '876'
    )
    if (hosted.length)
      throw new ProviderConfigurationError(
        hosted.map(
          (key) =>
            key +
            ' provider "876" is unavailable: 876 providers are not installed in this build. Select local (or s3 for storage).'
        )
      )
  }
  const selection = initializeProviderConfiguration(env)
  resolved.clear()
  for (const key of Object.keys(selection) as Key[]) get(key)
}

function get<K extends Key>(key: K): ProviderMap[K] {
  if (overrides[key]) return overrides[key] as ProviderMap[K]
  const existing = resolved.get(key)
  if (existing) return existing as ProviderMap[K]
  const selected = providerSelections()[key]
  const provider = (
    selected === '876'
      ? defaults()[key]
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
  resolved.clear()
  resetProviderConfigurationForTest()
}
