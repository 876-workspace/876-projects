---
title: Provider registry without hosted-specific code
---
Owner, 2026-12-15: Projects must run standalone with nothing private, and hosted with the private 876 provider package, from one codebase. This plan replaces the fixed `876 | local` provider kinds and the hard-coded hosted package loader with providers registered by id. Planning only until the owner starts implementation; a cloud agent (Claude Duet) implements one phase per pull request.

## Summary

Checked on Projects main `8b3cb440a` and 876 main `9b827e04a` (2026-12-15):

- **Selection is fixed to two kinds.** `apps/api/src/configuration/providers.ts` types `ProviderKind = '876' | 'local'` for nine keys (`identity`, `entitlements`, `flags`, `storage`, `billing`, `work`, `time`, `runtimeFeatures`, `preferencePolicy`), plus `s3` and a `disk` alias for storage. `PROJECTS_PROVIDERS` sets every key at once.
- **The public validator checks private configuration.** `validateProviderConfiguration` (`providers.ts:91-172`) requires `API_URL`, `API_876_SECRET_KEY`, `OAUTH_ISSUER`, `BILLING_API_URL`, `WORK_API_URL`, `STORAGE_API_URL` and `TIME_API_URL` when `876` is selected. The private package repeats the same checks (`packages/projects-provider-876/src/configuration.ts` in 876).
- **The loader names the private package.** `apps/api/src/providers/hosted-package.ts` imports `@876/projects-provider-876` and expects `hostedProvidersInstalled` and `createHostedProviders(selected)`.
- **Other private names in public code:** `src/lib/configuration.ts:9,43` (`'876'`, `API_876_SECRET_KEY`), `apps/api/src/modules/delivery-library/delivery-library.routes.ts:178` (`identity === '876'`), `sdk/src/product/editions.ts` (Community and Cloud editions, retired by platform Decision D01), `mcp/src/config.ts` and `cli/src/**` (`API_876_SECRET_KEY`).
- **No CI builds or tests the public repository.** `.github/workflows/` holds `commit-rules`, `pr-policy`, `progressive-docs`, `projects-migrations` and `projects-release` only. `scripts/verify-self-hosted.mjs` is a local smoke script. The API type check fails on main (275 errors, PROJ-866).

## Decisions

- D01 Providers are selected by registered id
- D02 Provider packages are listed explicitly and export one descriptor set
- D03 Each provider validates its own configuration
- D04 Capability keys come from the registry
- D05 Public code names no private package, variable or service
- D06 The web reads one service key variable

Roadmap rules that apply: platform plan D01, D04, D05, D11, D12 (`plans/projects-platform-roadmap/`).

## Phases

| Phase | Name | Issue | Brief | Repository |
| --- | --- | --- | --- | --- |
| Phase 1 | Provider registry by registered id | PROJ-825 | `briefs/01-provider-registry-by-id.md` | 876-projects |
| Phase 2 | 876 provider package on the registry | PROJ-826 | `briefs/02-876-provider-package-on-the-registry.md` | 876 |
| Phase 3 | Private names out of public code | PROJ-825 | `briefs/03-private-names-out-of-public-code.md` | 876-projects |
| Phase 4 | Standalone build and boundary check in CI | PROJ-827 | `briefs/04-standalone-ci-and-boundary-check.md` | 876-projects |
| Phase 5 | Provider authoring documentation | PROJ-827 | `briefs/05-provider-authoring-documentation.md` | 876 Projects docs |

Phase 1 merges into `feat/provider-registry` but not into Projects main until Phase 2 is reviewed, because hosted startup needs both (release coupling below). Phases 3 and 4 follow on the same integration branch. Phase 5 runs last, by a local documentation worker.

The product modules plan (`plans/product-modules-and-navigation/`) defines `providerCapabilityKeys()` in its Phase 1; this plan's Phase 1 reimplements it from descriptors without changing its signature. If the modules plan has not merged yet, this Phase 1 adds the function itself with the same signature.

## Release coupling

Hosted Projects starts only when the release has Phase 1 and the installed private package has Phase 2. The orchestrator ships them together:

1. Merge Phases 1 to 4 to Projects main and tag a release candidate.
2. Publish the SDK tarball to 876 `vendor/projects-sdk/`, merge Phase 2 in 876, build the provider package tarball.
3. Before deploying, change the hosted environment: add `PROJECTS_PROVIDER_PACKAGES=@876/projects-provider-876`; set `PROJECTS_SERVICE_KEY` on the web to the value of its current `API_876_SECRET_KEY`; confirm `STORAGE_PROVIDER` is not `disk` (alias removed).
4. Deploy once and check startup logs and sign-in.

## Risks

| Risk | Mitigation |
| --- | --- |
| Hosted startup fails after deploy | Release coupling steps; startup fails loudly with the missing package or id named, never silently local (platform D05) |
| A provider id typo falls back to local | Unknown ids stop startup and list the registered ids (D01) |
| Two packages register the same key and id | Startup error naming both packages (D02) |
| The boundary check blocks unrelated work | Allowlist file with an Issue per entry (D05) |
| API type check still failing | CI runs the SDK and web type checks and scoped tests; the API type check joins when PROJ-866 closes |

## Verification

- Scoped tests per phase.
- Standalone: `scripts/verify-self-hosted.mjs` passes with no private package installed and no `PROJECTS_PROVIDER_PACKAGES`.
- Hosted (orchestrator, before release): API starts on a dev environment with the Phase 2 package and the release coupling environment; sign-in and an Issue list load.
- The Phase 4 boundary check passes on the integration branch.

## Out of scope

- New provider contracts (Customers adds its own in `plans/customer-directory-provider/`).
- Renaming MCP and CLI credentials (`API_876_SECRET_KEY` in `mcp/` and `cli/`): allowlisted, tracked by a new Issue the orchestrator files at Phase 4.
- Multiple providers for one key at the same time.
