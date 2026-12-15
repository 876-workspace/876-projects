# Build the provider registry with selection by id

## Objective

The Projects API selects each provider by a registered id, loads provider packages only from `PROJECTS_PROVIDER_PACKAGES`, and validates only the selected descriptors. The built-in `local` and `s3` providers register through the same contract. Standalone behaviour is unchanged.

Tracking: Issue PROJ-825; plan "Provider registry without hosted-specific code", Phase 1; branch `feat/provider-registry/phase-1` → pull request into `feat/provider-registry`.

## Read first

Decisions D01 to D04 in `plans/provider-registry/decisions/`. Code:

- `apps/api/src/configuration/providers.ts` (all 172 lines) and `providers.test.ts`
- `apps/api/src/providers/index.ts` (all 119 lines), `hosted-package.ts` (all 99 lines), `__tests__/registry.test.ts`, `provider-ids.test.ts`
- `apps/api/src/configuration/authentication.ts` (`validateAuthentication`), `apps/api/src/configuration/startup.ts`
- `sdk/src/types/providers.ts:293-312` (`ProjectsProviders`, `ProjectsProviderEntry`), `sdk/src/providers.ts` (public exports)
- If the product modules plan has merged: `apps/api/src/providers/capabilities.ts`

## Requirements

### 1. SDK contract

Create `sdk/src/types/provider-registry.ts` with `ProviderKey`, `ProviderEnvironment`, `ProviderDescriptor` and `ProviderPackage` exactly as in D02. Export them from `sdk/src/providers.ts`. Delete `ProjectsProviderEntry` from `sdk/src/types/providers.ts` and its export.

### 2. Built-in package (`apps/api/src/providers/built-in.ts`, new)

```ts
export const builtInProviderPackage: ProviderPackage = {
  name: 'built-in',
  descriptors: [
    { key: 'identity', id: 'local', validate: validateLocalIdentity, create: () => identityLocal },
    { key: 'entitlements', id: 'local', create: () => entitlementsLocal },
    { key: 'flags', id: 'local', create: () => flagsLocal },
    { key: 'storage', id: 'local', validate: validateLocalStorage, create: () => storageLocal },
    { key: 'storage', id: 's3', validate: validateS3Storage, create: () => storageS3 },
    { key: 'billing', id: 'local', create: () => billingLocal },
    { key: 'work', id: 'local', create: () => workLocal },
    { key: 'time', id: 'local', create: () => timeLocal },
    { key: 'runtimeFeatures', id: 'local', create: () => runtimeFeaturesLocal },
    { key: 'preferencePolicy', id: 'local', create: () => preferencePolicyLocal },
  ],
}
```

Move the checks out of `validateProviderConfiguration` into these functions, keeping each message text:

| Function | Checks moved from `providers.ts` |
| --- | --- |
| `validateLocalIdentity` | `LOCAL_AUTH_SECRET` (32 bytes), `LOCAL_SERVICE_KEY` when set (32 bytes), `validateAuthentication(env, 'local')` |
| `validateLocalStorage` | `LOCAL_AUTH_SECRET` (32 bytes), `LOCAL_STORAGE_DIR` absolute, `LOCAL_STORAGE_URL` HTTP(S) |
| `validateS3Storage` | `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, optional `S3_ENDPOINT`/`S3_PUBLIC_URL` URLs, `S3_FORCE_PATH_STYLE` true or false |

Put the shared helpers (`requireValue`, `requireUrl`, `requireSecret`) in `apps/api/src/configuration/checks.ts` as pure functions returning problem strings. Duplicate problems from two descriptors (for example `LOCAL_AUTH_SECRET`) appear once.

### 3. Selection (`apps/api/src/configuration/providers.ts`)

```ts
export const PROVIDER_KEYS = ['identity','entitlements','flags','storage','billing','work','time','runtimeFeatures','preferencePolicy'] as const
export type ProviderSelections = Readonly<Record<ProviderKey, string>>
export function parseProviderSelections(env: ProviderEnvironment): ProviderSelections
```

Rules from D01: `<KEY>_PROVIDER` variable names stay as in `selectors` today; `ENTITLEMENTS_PROVIDER` falls back to `IDENTITY_PROVIDER` then `PROJECTS_PROVIDERS`; default `local`; every value must match `/^[a-z][a-z0-9-]{0,39}$/` (problem: `"<VAR> must be a provider id (lowercase letters, digits and dashes)."`). The `disk` alias is deleted. Delete `ProviderKind` and `validateProviderConfiguration`; keep `providerSelections()`, `initializeProviderConfiguration()` (now parse only) and `resetProviderConfigurationForTest()`.

### 4. Registry (`apps/api/src/providers/registry.ts`, new; delete `hosted-package.ts`)

```ts
export type ProviderPackageLoader = (specifier: string) => Promise<unknown>
export async function loadProviderPackages(env: ProviderEnvironment, load?: ProviderPackageLoader): Promise<ProviderPackage[]>
export function buildRegistry(packages: readonly ProviderPackage[]): Map<`${ProviderKey}:${string}`, { descriptor: ProviderDescriptor; packageName: string }>
export function resolveSelected(registry, selections, env): Partial<ProjectsProviders>
```

| Situation | Result (all as `ProviderConfigurationError`, problems collected before throwing) |
| --- | --- |
| `PROJECTS_PROVIDER_PACKAGES` names a package that is not installed (`ERR_MODULE_NOT_FOUND` for that specifier only) | `"<specifier> is listed in PROJECTS_PROVIDER_PACKAGES but is not installed."` |
| Installed package throws while importing, or a dependency inside it is missing | rethrow unchanged (keep today's `isMissingPackage` distinction) |
| Export missing or wrong shape (`projectsProviderPackage.descriptors` not an array, a descriptor without `key`, `id` or `create`, or an unknown `key`) | `"<specifier> is not a Projects provider package: <reason>."` |
| Same key and id registered twice | `"<key> provider \"<id>\" is registered by both <a> and <b>."` |
| Selected id not registered for a key | `"<VAR>=<id> has no registered provider. Registered for <key>: <ids comma-separated>."` |
| Selected descriptor's `validate` returns problems | those problems |
| Selected descriptor's `create` throws | `"<key> provider \"<id>\" failed to start: <message>."` |

Only selected descriptors are validated and created. Unselected packages still load (so their duplicates are reported) but nothing else runs.

### 5. Facade (`apps/api/src/providers/index.ts`)

`initializeProviders(env = process.env, load?)`: parse selections, `loadProviderPackages`, `buildRegistry([builtInProviderPackage, ...loaded])`, `resolveSelected`, store the created providers, then compute capability keys (D04). The `providers` getters keep their names and types. Before `initializeProviders` has run (tests, scripts), a getter for a key whose selection is `local` or `s3` creates the built-in provider lazily, as today; any other id throws `"<key> provider \"<id>\" is not loaded: await initializeProviders() before serving."`. `setProvidersForTest` keeps its behaviour.

### 6. Capability keys

Implement `providerCapabilityKeys()` in `apps/api/src/providers/capabilities.ts` per D04 (create the file if the modules plan has not merged; same signature).

### 7. Startup and examples

`apps/api/src/configuration/startup.ts` calls `initializeProviders` and no longer calls a separate validator. Update `apps/api/.env.example`: document `PROJECTS_PROVIDER_PACKAGES` (empty for standalone), remove `disk` from comments, and remove every hosted-only variable from the file.

## Constraints

- Public code must not name the private package, its variables or `'876'` in the files this phase touches. Tests may use a fake package named `@acme/projects-provider-test`.
- No change to any provider contract or implementation.
- Delete replaced code outright; no aliases.

## Out of scope

- The private package (Phase 2). Other private names in public code (Phase 3). CI (Phase 4).

## Verification

| File | Cases |
| --- | --- |
| `apps/api/src/configuration/providers.test.ts` | default `local`; `PROJECTS_PROVIDERS=acme` sets every key; per-key override wins; entitlements follows identity; invalid id text rejected; `disk` rejected |
| `apps/api/src/providers/__tests__/registry.test.ts` (rewrite) | one case per row of the table in section 4, using an injected `load`; standalone default loads no package; a fake package's `identity` descriptor is used when `IDENTITY_PROVIDER=acme`; only selected descriptors are validated |
| `apps/api/src/providers/built-in.test.ts` (new) | each validate function with its moved messages; S3 problems only when `s3` is selected |
| `apps/api/src/providers/capabilities.test.ts` | fake billing provider with `capabilities: { projections: true }` gives `billing.projections`; disabled time drops `time` |
| `apps/api/src/providers/provider-ids.test.ts` | updated to the new selection and loader; no `876` fixtures |
| `apps/api/src/configuration/authentication.test.ts` | unchanged behaviour |

Run with `pnpm --filter @876/projects-api exec vitest run <files>` and `pnpm --filter @876/projects exec vitest run src/types`. Then `pnpm --filter @876/projects typecheck`. Do not run the whole API type check (PROJ-866); instead run `pnpm --filter @876/projects-api exec tsc --noEmit -p tsconfig.json 2>&1 | grep -E "src/(providers|configuration)/"` and report that it prints nothing.

## Deliverables

- Pull request into `feat/provider-registry` titled `feat(providers): Select providers by registered id`.
- Report at `plans/provider-registry/reports/01-provider-registry-by-id.md` (Summary, Changes, Changed files, Verification table, Deviations, Known limitations, Follow-up actions).
