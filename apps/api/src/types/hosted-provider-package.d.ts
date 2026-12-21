// The hosted provider package is private and installed beside a hosted release
// only, so it is absent from this repository's dependencies. Declare its entry
// as unvalidated; `loadHostedProviders` checks the exported shape at runtime.
declare module '@876/projects-provider-876' {
  export const hostedProvidersInstalled: unknown
  export const createHostedProviders: unknown
}
