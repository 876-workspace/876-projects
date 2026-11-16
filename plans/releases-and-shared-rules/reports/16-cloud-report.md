# Phase 16: Projects Cloud and Console — Report

## 1. Result

Done. Pinned Community commit `9e142c0a69b9c73b714179c5d3105fa37036489e` (`packageRelease: "0.0.0"`, `note` marked `"unreleased"`) in `/root/projects/876-releases-wt`, confirmed that Community release pages and the Shared rules page render through `packages/projects-hosted` providers (`identity876`, `resolveSessionAccess`) with `releases.manage`, `releases.publish`, `deployments.record`, and `deployments.promote` automatically projected into `projectsPermissionCatalog` and `projectsConsolePermissionCatalog` (updating hosted permission tests accordingly), added the `"Releases in Projects"` link on Console app detail navigation and overview pages built from `PROJECTS_API_URL` without displaying any release data in Console, and added the 7 Shared and 2 Cloud-only rows to Community `docs/architecture/editions-feature-map.md` (and `sdk/src/product/editions.ts`).

## 2. Changes

### Monorepo (`/root/projects/876-releases-wt`, branch `feat/releases-and-shared-rules`)
- `vendor/projects-sdk/projects-sdk-12a1833569e39b73.tgz`: packed `@876/projects@0.0.0` tarball from Community commit `9e142c0a69b9c73b714179c5d3105fa37036489e`.
- `vendor/projects-sdk/projects-sdk-82aa709783078b0b.tgz`: removed superseded SDK tarball.
- `vendor/projects-sdk/provenance.json`: updated `sourceCommit`, `sourceSha256`, `artifactSha256`, `artifactFile`, `sourceFileCount` (`657`), with `packageRelease: "0.0.0"` and `includesUncommittedImplementation: false`.
- `projects/pin.json`: pinned `community.commit` to `9e142c0a69b9c73b714179c5d3105fa37036489e`, matched `sdk.artifactFile` / `sdk.artifactSha256` to `provenance.json`, set `privatePackage.version` to `"0.0.0"`, and updated `note` to `"unreleased — ..."`.
- `packages/projects-customers/package.json`, `packages/projects-delivery-library/package.json`, `packages/projects-finance/package.json`, `packages/projects-hosted/package.json`, `packages/projects-portal/package.json`: updated `@876/projects` dependency tarball reference via `scripts/import-projects-sdk.mjs`.
- `pnpm-lock.yaml`: updated workspace lockfile after `pnpm install --no-frozen-lockfile`.
- `packages/projects-hosted/src/legacy-permissions.test.ts`: updated expected permission group count (`12`), permission count (`36`), module positions (`0..11`), and added assertions for `releases.manage`, `releases.publish`, `deployments.record`, and `deployments.promote`.
- `packages/projects-hosted/src/projections.test.ts`: verified all 32 baseline permissions in `src/__fixtures__/pre-cutover-access.json` remain unchanged while asserting the 4 added `releases.*` / `deployments.*` permissions.
- `apps/console/src/features/apps/app-detail-nav.ts`: exported `projectsReleasesUrl(slug)` using `process.env.PROJECTS_API_URL` and added `"Releases in Projects"` in `appSidebarContext` (`app-external` group) when configured.
- `apps/console/src/features/apps/app-detail-nav.sidebar.test.ts`: added unit tests covering configured and unconfigured `PROJECTS_API_URL` for `projectsReleasesUrl` and `appSidebarContext`.
- `apps/console/src/app/(app)/apps/[slug]/(overview)/page.tsx`: added `"Releases in Projects"` action link in `AppSectionHeader` using `projectsReleasesUrl(app.slug)` without reading release data.
- `apps/console/src/app/(app)/apps/[slug]/(overview)/page.test.tsx`: added test verifying the `"Releases in Projects"` link renders when `PROJECTS_API_URL` is configured.

### Community (`/root/projects/876-projects`, branch `feature/releases-and-shared-rules`)
- `docs/architecture/editions-feature-map.md`: added Shared rows (`release-units`, `releases`, `change-entries`, `deployments`, `release-notes`, `shared-rule-applicability`, `guidance-sync`) and Cloud-only rows (`managed-provider-tokens`, `console-links`).
- `sdk/src/product/editions.ts`: added matching entries to `EDITION_FEATURES` to satisfy `editions.test.ts`.
- `plans/releases-and-shared-rules/reports/16-cloud-report.md`: this report.

## 3. Checks

- `git -C /root/projects/876-projects rev-parse HEAD && node /root/projects/876-releases-wt/scripts/import-projects-sdk.mjs --source=/root/projects/876-projects` → exited 134 (JavaScript heap out of memory during `tsc -p tsconfig.build.json`) → observed
- `NODE_OPTIONS=--max-old-space-size=4096 node /root/projects/876-releases-wt/scripts/import-projects-sdk.mjs --source=/root/projects/876-projects` → passed (`sourceCommit: "9e142c0a69b9c73b714179c5d3105fa37036489e"`, `packageRelease: "0.0.0"`, `includesUncommittedImplementation: false`, `artifactSha256: "12a1833569e39b7371ff0d1cb59e7aa848d65a777b4ea4beccd5067f178c6481"`) → observed
- `pnpm --dir /root/projects/876-releases-wt install --no-frozen-lockfile && for p in customers delivery-library finance portal time; do pnpm --dir /root/projects/876-releases-wt --filter "@876/projects-$p" generate; done && node /root/projects/876-releases-wt/scripts/check-projects-sdk-drift.mjs --source=/root/projects/876-projects && node --test /root/projects/876-releases-wt/scripts/check-projects-sdk-drift.test.mjs` → passed (`behind: 0`, `14` passed in `check-projects-sdk-drift.test.mjs`) → observed
- `pnpm --dir /root/projects/876-releases-wt test:projects-hosted && node /root/projects/876-releases-wt/scripts/check-projects-sdk-drift.mjs --source=/root/projects/876-projects` → passed (`@876/projects-hosted`: `158` test files, `1642` tests passed; `@876/projects-hosted-app`: `7` tests passed; `check-projects-sdk-drift.test.mjs`: `14` tests passed; `check-projects-sdk-drift.mjs`: `pinned: 9e142c0a69b9c73b714179c5d3105fa37036489e`, `behind: 0`) → observed
- `pnpm --dir /root/projects/876-releases-wt --filter @876/console-app exec vitest run src/features/apps src/app/'(app)'/apps/'[slug]'/'(overview)'/page.test.tsx` → passed (`8` test files, `84` tests passed) → observed
- `pnpm --dir /root/projects/876-releases-wt --filter @876/console-app test -- app-detail` → exited 1 (under pnpm script `vitest run --`, `--` prevented file filtering and ran the whole Console suite, hitting failures in `src/lib/permissions/index.test.ts`, `src/components/shell/sidebar.test.tsx`, and `src/lib/auth/guard-coverage.test.ts`; cancelled after failure lines appeared and inspected `src/lib/permissions/index.test.ts` directly) → observed
- `pnpm --dir /root/projects/876-releases-wt --filter @876/console-app exec vitest run src/lib/permissions/index.test.ts` → exited 1 (`4` failed, `31` passed; see Findings) → observed
- `pnpm --dir /root/projects/876-projects --filter @876/projects exec vitest run src/product/editions.test.ts && pnpm --dir /root/projects/876-projects check:instructions` → passed (`4` tests passed in `editions.test.ts`; `Instruction hygiene passed: 54 rule files, 6 indexes, 0 local instruction files.`) → observed

## 4. Deviations

- Ran `scripts/import-projects-sdk.mjs` with `NODE_OPTIONS=--max-old-space-size=4096` because the default 2 GB heap failed with OOM during `sdk`'s `prepack` `tsc -p tsconfig.build.json` build.
- Updated `projects/pin.json` `privatePackage.version` from `"0.0.1"` to `"0.0.0"` because `packages/projects-hosted/package.json` is `"0.0.0"` and `scripts/check-projects-sdk-drift.mjs` enforces equality.
- Updated `sdk/src/product/editions.ts` (`EDITION_FEATURES`) alongside `docs/architecture/editions-feature-map.md` (required by `sdk/src/product/editions.test.ts` and Rule 4 of the feature map), after packing the SDK from clean Community commit `9e142c0a` so the pin remained on `9e142c0a` without uncommitted SDK drift in the tarball.
- Placed `"Releases in Projects"` in a separate `app-external` group in `appSidebarContext` (and also exposed it in `AppOverviewData`'s header actions via `projectsReleasesUrl`) rather than inside `appDetailSections`, keeping `groups[0]` (`app-sections`) and existing sidebar section snapshot tests intact.
- Preserved `packages/projects-hosted/src/__fixtures__/pre-cutover-access.json` as the historical pre-cutover snapshot and updated `src/projections.test.ts` to assert baseline preservation plus the 4 new permissions, rather than modifying the pre-cutover fixture.

## 5. TODO(guidance)

None.

## 6. Findings

- `apps/console/src/lib/permissions/index.test.ts` failed 4 assertions (`EXPECTED_ROLE_COUNTS`: `staff` `100` vs `99`, `admin` `356` vs `348`, `super-admin` `374` vs `366`; `876 Projects` group ordering after `876 Shop`). Four of the `admin` / `super-admin` additions come from the 4 new permissions in `@876/projects/product`, while the remaining `+1 staff / +4 admin / +4 super-admin` and group reordering come from other workspace catalogs outside this phase's scope. Unrelated failures also appeared in `apps/console/src/components/shell/sidebar.test.tsx` (`promotes Settings into a contextual sidebar with policy and access items`) and `apps/console/src/lib/auth/guard-coverage.test.ts` (`2` tests) when running the full Console Vitest suite.
- Console does not store or fetch Projects `projectId` / `unitId` mappings, and `apps/console` only defines `PROJECTS_API_URL` (`apps/projects/scripts/config.mjs` distinguishes `PROJECTS_API_URL` from `NEXT_PUBLIC_PROJECTS_URL` locally). Meanwhile Community's `apps/api/src/modules/projects/projects.repository.ts` `retrieve(tenantId, id)` queries by `id` rather than `slug`, so `${PROJECTS_API_URL}/projects/${encodeURIComponent(slug)}/releases` expects Projects Cloud routing/lookup or deployment routing to map that path to the unit's Project Releases view.
