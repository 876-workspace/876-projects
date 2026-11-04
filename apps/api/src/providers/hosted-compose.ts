import { entitlements876 } from './entitlements/876.js'
import { identity876 } from './identity/876.js'
import { flags876 } from './flags/876.js'
import { storage876 } from './storage/876.js'
import { billing876 } from './billing/876.js'
import { work876 } from './work/876.js'
import { time876 } from './time/876.js'

/**
 * Bundled hosted provider composition.
 *
 * A hosted distribution may substitute this module at build time
 * (`PROJECTS_PROVIDERS_ENTRY` in src/server/tsup.config.ts) with a private
 * module exporting the same `hostedProviders` shape, implemented against the
 * public provider contracts. The community build compiles only this file's
 * bundled implementations; no private module is referenced by source.
 */
export const createHostedProviders = () => ({
  entitlements: entitlements876,
  identity: identity876,
  flags: flags876,
  storage: storage876,
  billing: billing876,
  work: work876,
  time: time876,
})
