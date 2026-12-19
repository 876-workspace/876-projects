# Report: Stripe-style SDK reference reader

Issue: PROJ-966 · Phase 9 · Branch `feat/docs-sdk-reader` (from `feat/docs-api-reader`) · Pull request into `feature/documentation-publications` · Worker: Claude Duet (Opus 5.5)

## Summary

An `sdk-reference` publication now opens with eight set-up sections (Introduction, Installation, Client set-up and authentication, Configuration, Error handling, TypeScript support, Pagination, Compatibility), filled only from discovery, and a "No SDK method" list of endpoints that no SDK method implements and no exclusion reason covers. A method page shows the qualified call (`projects.issues.list`), the signature, parameters and return type linked to written type pages, how the result arrives (object, envelope, thrown error or discriminated result), the error codes of the endpoint it calls, the linked endpoint, and a TypeScript example in the code panel. Types get their own `type` template and page reader: properties with optionality and nullability, enum values or union variants, and the discriminator of a union.

## Changes

- `sdk/src/docs-templates.ts`:
  - New unit kind and template `type` (name, package, typeKind, definition, properties, members, discriminator), placed in the `sdk-reference` set; `CONTRACT_ENTITY_UNIT_KIND.type` is now `type`, so a type entity and its page share a key (the key text is unchanged).
  - `sdk-method` gains optional `qualifiedName`, `delivery` and `endpoint` fields.
  - `SDK_SETUP_SECTIONS`, `SdkSetupEvidence`, `sdkSetup(evidence)`; `SDK_RESULT_DELIVERIES`, `sdkResultDelivery(returns)`, `sdkQualifiedName(client, method)`.
- `sdk/src/docs-page-shapes.ts`: shapes for `sdk-method` and `type`. `sdk/src/docs-vocabulary.ts`: the `type` label.
- `sdk/src/types/docs.ts`: page detail carries optional `sdk`, a discriminated contract for a method or a type. `sdk/src/types/docs-publications.ts`: publication detail carries optional `setup` and `uncoveredEndpoints`.
- API (`docs.reference-contracts.ts`): `sdkMethodContract` (signature, parameters, return type, delivery, `implements` endpoint with its page and raised codes, client name from the SDK entity), `typeContract` (properties, members, `unionDiscriminator`), type names resolved to written type pages of the same container, `sdkSetupEvidence`, `setupWithPages`, `uncoveredEndpoints` (skips endpoints whose discovery details carry `sdkExclusion`). `docs.reads.ts` adds `sdk` to method and type pages; `docs.publications.ts` adds `setup` and `uncoveredEndpoints` to SDK reference publications, scoped to the subject container when the publication has one.
- Web: `docs-sdk-reference.ts` (example builder, delivery text, key hrefs) and `components/docs-sdk-reference.tsx` (`DocsSdkMethod`, `DocsSdkType`, `DocsSdkUncovered`); `docs-detail.tsx` renders the contract under the page header and leaves out the stored fields it already shows; `docs-data.tsx` puts the TypeScript example first in the code panel; `docs-publication-view.tsx` shows Set up and No SDK method; the introduction component takes a heading and id prefix so the SDK set-up reuses it.

## Changed files

- `sdk/src/docs-templates.ts`, `sdk/src/docs-page-shapes.ts`, `sdk/src/docs-vocabulary.ts`, `sdk/src/types/docs.ts`, `sdk/src/types/docs-publications.ts`
- `apps/api/src/modules/docs/docs.reference-contracts.ts`, `docs.reads.ts`, `docs.publications.ts`
- `src/features/docs/docs-sdk-reference.ts` (new); `src/features/docs/components/docs-sdk-reference.tsx` (new), `docs-detail.tsx`, `docs-data.tsx`, `docs-publication-view.tsx`, `docs-api-introduction.tsx`
- Tests: `sdk/src/docs-sdk-reference.test.ts` (new); `apps/api/src/modules/docs/__tests__/docs.reference-contracts.test.ts`, `docs.publications.service.test.ts`; `src/features/docs/components/docs-sdk-reference.test.tsx` (new), `docs-api-reference.test.tsx`

## Verification

- `pnpm exec vitest run --config vitest.config.ts src/features/docs/components/docs-sdk-reference.test.tsx src/features/docs/components/docs-api-reference.test.tsx`: 9 passed (method page with linked types, delivery, errors, endpoint and example; discriminated union type page; properties with optional and nullable; the No SDK method list).
- `pnpm exec vitest run --config vitest.config.ts src/features/docs "src/app/(app)/projects/[projectId]/docs"`: 382 passed, 1 failed (the `maintain` page filter test that fails the same way on the base branch).
- `cd sdk && pnpm exec vitest run src/docs-templates.test.ts src/docs-sdk-reference.test.ts`: 171 passed. Before placing `type` in the SDK set, `docs-templates.test.ts` caught the new kind without a set; that is fixed.
- `cd apps/api && pnpm exec vitest run --config vitest.config.ts src/modules/docs/__tests__/docs.reference-contracts.test.ts src/modules/docs/__tests__/docs.publications.service.test.ts src/modules/docs/__tests__/docs.catalog.test.ts src/modules/docs/__tests__/docs.units.test.ts`: 91 passed.
- Type check of the touched files (web, API, SDK, MCP; filtered to changed paths and the new unit kind): no errors. ESLint and Prettier on the changed files: clean.

## Deviations

- Repository: `876-workspace/876-projects`, as in earlier phases.
- Set-up pages are computed sections on the publication landing, not provisioned page rows (the same choice as Phase 8's introduction). Configuration and Compatibility stay "Not documented yet" because discovery does not record client options or supported runtimes; a written page with the section's key or title is linked when present.
- Errors on a method page are the codes its endpoint raises. Discovery does not trace errors through SDK method bodies.
- The TypeScript example uses the parameter names from the signature, not sample values, and unpacks `{ data, error }` only when the return type is an envelope.
- An SDK exclusion reason is read from the endpoint's discovery details (`sdkExclusion`). No policy setting writes it yet.
- The Brief listed new components beside `docs-reference.tsx`; they are in `docs-sdk-reference.tsx`, rendered from `docs-detail.tsx` where the page header is built.

## Known limitations

- Type links resolve only to type pages that exist; types without a written page show as code.
- Nested object properties are shown as their type text; expanding nested inline objects into sub-rows is left for later.
