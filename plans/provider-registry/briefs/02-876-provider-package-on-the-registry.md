# Move the 876 provider package onto the provider registry

## Objective

`@876/projects-provider-876` exports `projectsProviderPackage` with one descriptor per hosted provider, each validating its own configuration, so the public Projects API no longer validates or names anything hosted. Behaviour of every hosted provider is unchanged.

Tracking: Issue PROJ-826; plan "Provider registry without hosted-specific code", Phase 2; repository 876 (`876-workspace/876`); branch `feat/projects-provider-registry` → pull request into 876 `main`, merged only together with the Projects release that contains Phase 1 (plan section "Release coupling").

## Read first

- Projects repository: `plans/provider-registry/plan.md`, Decisions D02 and D03, and the Phase 1 report. The contract is `sdk/src/types/provider-registry.ts` on `feat/provider-registry`.
- 876 repository: `packages/projects-provider-876/src/index.ts` (all), `src/configuration.ts` (all), `src/index.test.ts`, `package.json` (the `@876/projects` devDependency points at `vendor/projects-sdk/projects-sdk-<hash>.tgz`).

## Requirements

1. **SDK pin.** The orchestrator publishes a Projects SDK tarball built from `feat/provider-registry` into `vendor/projects-sdk/` and gives you its file name. Point `devDependencies["@876/projects"]` at it. If no tarball is provided, build one from the Projects branch with `pnpm --filter @876/projects pack` and state that in the report.
2. **Descriptors.** Replace `index.ts` with:

```ts
import type { ProviderPackage } from '@876/projects/providers'
export const projectsProviderPackage: ProviderPackage = {
  name: '@876/projects-provider-876',
  descriptors: [
    { key: 'identity', id: '876', validate: validateIdentity, create: () => identity876 },
    { key: 'entitlements', id: '876', validate: validateCoreClient, create: () => entitlements876 },
    { key: 'flags', id: '876', validate: validateCoreClient, create: () => flags876 },
    { key: 'storage', id: '876', validate: validateStorage, create: () => storage876 },
    { key: 'billing', id: '876', validate: validateBilling, create: () => billing876 },
    { key: 'work', id: '876', validate: validateWork, create: () => work876 },
    { key: 'time', id: '876', validate: validateTime, create: () => time876 },
    { key: 'runtimeFeatures', id: '876', create: () => runtimeFeatures876 },
    { key: 'preferencePolicy', id: '876', create: () => preferencePolicy876 },
  ],
}
```

3. **Validation** (`configuration.ts`): split `validateConfiguration` into the functions above, each `(env) => string[]`, keeping today's messages:

| Function | Requires |
| --- | --- |
| `validateCoreClient` | `API_URL` (HTTP(S), no credentials), `API_876_SECRET_KEY` |
| `validateIdentity` | `validateCoreClient` plus `OAUTH_ISSUER`, `OAUTH_AUDIENCE`, optional `OAUTH_JWKS_URL`, and in production `SESSION_COOKIE_SECRET` or `WORKOS_COOKIE_PASSWORD` |
| `validateBilling` | `validateCoreClient` plus `BILLING_API_URL` |
| `validateStorage` | `validateCoreClient` plus `STORAGE_API_URL` |
| `validateWork` | `validateCoreClient` plus `WORK_API_URL` |
| `validateTime` | when `TIME_API_URL` is set: `validateCoreClient` plus a valid `TIME_API_URL`; when unset: nothing (Time stays disabled, as today) |

4. Delete `hostedProvidersInstalled`, `createHostedProviders` and `validateConfiguration`.

## Constraints

- No change inside `src/providers/**` except imports.
- No Projects repository change.

## Out of scope

- Customers (added by the Customers plan's hosted adapter phase).

## Verification

Rewrite `src/index.test.ts`: the package has nine descriptors, one per key, all id `876`; each validate function with a missing variable returns its message; `validateTime` passes with no `TIME_API_URL`; `create()` returns the same objects the old entry returned (`identity.appSlug === '876-projects'`, `time.enabled === false` without `TIME_API_URL`). Run `pnpm --filter @876/projects-provider-876 test` and `pnpm --filter @876/projects-provider-876 typecheck`. Report the counts.

## Deliverables

- Pull request into 876 `main` titled `feat(projects-provider): Register 876 providers through the provider registry`, marked draft until the orchestrator is ready to release.
- Report at `plans/provider-registry/reports/02-876-provider-package-on-the-registry.md` in the Projects repository (open a small pull request into `feat/provider-registry` with only the report).
