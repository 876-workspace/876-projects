/**
 * Hosted provider extension slot.
 *
 * The Community build bundles no hosted provider implementations. A hosted
 * distribution substitutes this module at build time (`PROJECTS_PROVIDERS_ENTRY`
 * in apps/api/tsup.config.ts, or the dev loader) with a private module that
 * exports `hostedProvidersInstalled = true` and a `createHostedProviders`
 * returning every provider, implemented against the public provider contracts.
 * No source in this repository references the private module.
 */
export const hostedProvidersInstalled: boolean = false

export const createHostedProviders = (): never => {
  throw new Error('876 providers are not installed in this build.')
}
