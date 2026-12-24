// Hosted releases install this optional package. Its exports are validated
// at runtime by loadHostedProviders before any provider is used.
declare module '@876/projects-provider-876' {
  export const hostedProvidersInstalled: unknown
  export const createHostedProviders: unknown
}
