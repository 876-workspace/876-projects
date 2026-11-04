import { identity876 } from './identity/876.js'
import { flags876 } from './flags/876.js'
import { storage876 } from './storage/876.js'
import { billing876 } from './billing/876.js'
import { work876 } from './work/876.js'
import { time876 } from './time/876.js'
import { identityLocal } from './identity/local.js'
import { flagsLocal } from './flags/local.js'
import { storageLocal } from './storage/local.js'
import { billingLocal } from './billing/local.js'
import { workLocal } from './work/local.js'
import { timeLocal } from './time/local.js'
import type { IdentityProvider } from './identity/types.js'
import type { FlagsProvider } from './flags/types.js'
import type { StorageProvider } from './storage/types.js'
import type { BillingProvider } from './billing/types.js'
import type { WorkProvider } from './work/types.js'
import type { TimeProvider } from './time/types.js'

type ProviderMap = {
  identity: IdentityProvider
  flags: FlagsProvider
  storage: StorageProvider
  billing: BillingProvider
  work: WorkProvider
  time: TimeProvider
}
type Key = keyof ProviderMap
type Override = Partial<ProviderMap>
const ENV: Record<Key, string> = {
  identity: 'IDENTITY_PROVIDER', flags: 'FLAGS_PROVIDER', storage: 'STORAGE_PROVIDER',
  billing: 'BILLING_PROVIDER', work: 'WORK_PROVIDER', time: 'TIME_PROVIDER',
}
const defaults: ProviderMap = {
  identity: identity876, flags: flags876, storage: storage876,
  billing: billing876, work: work876, time: time876,
}
const locals: ProviderMap = {
  identity: identityLocal, flags: flagsLocal, storage: storageLocal,
  billing: billingLocal, work: workLocal, time: timeLocal,
}
let overrides: Override = {}
const resolved = new Map<Key, ProviderMap[Key]>()

function get<K extends Key>(key: K): ProviderMap[K] {
  if (overrides[key]) return overrides[key] as ProviderMap[K]
  const existing = resolved.get(key)
  if (existing) return existing as ProviderMap[K]
  const selected = (process.env[ENV[key]] ?? '876').trim()
  if (selected !== '876' && selected !== 'local' && !(key === 'storage' && selected === 'disk')) {
    throw new Error(`Invalid ${ENV[key]} value "${selected}". Supported providers: 876, local${key === 'storage' ? ', disk' : ''}.`)
  }
  const provider = selected === '876' ? defaults[key] : locals[key]
  resolved.set(key, provider)
  return provider
}

export const providers = {
  get identity() { return get('identity') },
  get flags() { return get('flags') },
  get storage() { return get('storage') },
  get billing() { return get('billing') },
  get work() { return get('work') },
  get time() { return get('time') },
}

/** Test-only registry override. Passing no argument clears overrides and cached resolutions. */
export function setProvidersForTest(value?: Override): void {
  overrides = value ?? {}
  resolved.clear()
}
