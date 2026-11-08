/**
 * Private hosted provider fixture for the composition proof.
 *
 * Never imported by application source. A hosted build points
 * `PROJECTS_PROVIDERS_ENTRY` here (or at its real private implementation)
 * and the tsup esbuild alias substitutes the empty hosted-compose slot with
 * this module at build time.
 *
 * The marker string is grepped from the built server bundle by
 * scripts/verify-hosted-provider-composition.mjs. This fixture composes the
 * public local providers; a real hosted entry supplies its own.
 */
import { entitlementsLocal } from '../../apps/api/src/providers/entitlements/local.js'
import { identityLocal } from '../../apps/api/src/providers/identity/local.js'
import { flagsLocal } from '../../apps/api/src/providers/flags/local.js'
import { storageLocal } from '../../apps/api/src/providers/storage/local.js'
import { billingLocal } from '../../apps/api/src/providers/billing/local.js'
import { workLocal } from '../../apps/api/src/providers/work/local.js'
import { timeLocal } from '../../apps/api/src/providers/time/local.js'

const hostedEntitlementsMarker = 'HOSTED-PROVIDER-MARKER-876'
console.info(hostedEntitlementsMarker)

export const hostedProvidersInstalled = true

export const createHostedProviders = () => ({
  entitlements: entitlementsLocal,
  identity: identityLocal,
  flags: flagsLocal,
  storage: storageLocal,
  billing: billingLocal,
  work: workLocal,
  time: timeLocal,
})
