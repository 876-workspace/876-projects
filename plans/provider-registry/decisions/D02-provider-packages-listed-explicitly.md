# Provider packages are listed explicitly and export one descriptor set

Status: accepted (proposed by the orchestrator; owner approved planning 2026-12-15)

## Decision

`PROJECTS_PROVIDER_PACKAGES` is a comma-separated list of package specifiers to load at startup (empty or unset: none). Each package's entry module exports:

```ts
export const projectsProviderPackage: ProviderPackage
```

```ts
// sdk/src/types/provider-registry.ts, exported from @876/projects/providers
export type ProviderKey = keyof ProjectsProviders
export type ProviderEnvironment = Readonly<Record<string, string | undefined>>
export interface ProviderDescriptor<K extends ProviderKey = ProviderKey> {
  readonly key: K
  readonly id: string                                  // lowercase letters, digits and dashes
  validate?(env: ProviderEnvironment): readonly string[] // problems; empty means valid
  create(env: ProviderEnvironment): ProjectsProviders[K]
}
export interface ProviderPackage {
  readonly name: string                                // shown in errors
  readonly descriptors: readonly ProviderDescriptor[]
}
```

The built-in descriptors (`local` for each key, `s3` for storage) are a `ProviderPackage` named `built-in`, registered in code before any listed package. Registering the same key and id twice stops startup naming both packages. Only selected descriptors are validated and created.

## Alternatives considered

- Discover packages by a naming convention in `node_modules`: implicit, and installs a provider by accident.
- Keep one hard-coded optional package: names the private package in public code.

## Consequences

`hosted-package.ts`, `HOSTED_PROVIDER_PACKAGE`, `hostedProvidersInstalled`, `createHostedProviders` and `ProjectsProviderEntry` are deleted. The private package exports `projectsProviderPackage` (Phase 2). Hosted deployments add `PROJECTS_PROVIDER_PACKAGES=@876/projects-provider-876`.
