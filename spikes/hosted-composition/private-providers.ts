/**
 * Private hosted provider fixture for the M1 composition proof.
 *
 * Never imported by application source. A hosted build points
 * `PROJECTS_PROVIDERS_ENTRY` here (or at its real private implementation)
 * and the tsup esbuild alias substitutes the bundled hosted-compose module
 * with this one at build time.
 *
 * The marker string is grepped from the built server bundle by
 * scripts/verify-hosted-provider-composition.mjs.
 */
import { entitlements876 } from '../../apps/api/src/providers/entitlements/876.js'
import { identity876 } from '../../apps/api/src/providers/identity/876.js'
import { flags876 } from '../../apps/api/src/providers/flags/876.js'
import { storage876 } from '../../apps/api/src/providers/storage/876.js'
import { billing876 } from '../../apps/api/src/providers/billing/876.js'
import { work876 } from '../../apps/api/src/providers/work/876.js'
import { time876 } from '../../apps/api/src/providers/time/876.js'

const hostedEntitlementsMarker = 'HOSTED-PROVIDER-MARKER-876'
console.info(hostedEntitlementsMarker)

export const createHostedProviders = () => ({
  entitlements: {
    ...entitlements876,
    resolveModules: async (
      organizationId: string,
      modules: string[] | undefined
    ) => {
      return entitlements876.resolveModules(organizationId, modules)
    },
  },
  identity: identity876,
  flags: flags876,
  storage: storage876,
  billing: billing876,
  work: work876,
  time: time876,
})
