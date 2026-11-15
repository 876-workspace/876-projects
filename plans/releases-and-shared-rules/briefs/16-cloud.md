# Phase 16: Projects Cloud and Console

**Worker:** Argon high. **Worktree:** `/root/projects/876-releases-wt` (monorepo). Read `00-shared-rules.md` first.
Needs 08, 10 and 15 merged to Community `main` and the user's go to bump the pin.

## Do

1. Bump the Community pin: `scripts/import-projects-sdk.mjs` with the Community commit that contains this run; check
   `projects/pin.json` and `vendor/projects-sdk/provenance.json` match (`artifactSha256`). `packageRelease` becomes the
   Community SDK release version once Phase 12 has tagged one; until then `0.0.0` and the note "unreleased".
2. Cloud host (`apps/projects`, `packages/projects-hosted`): confirm the release pages and Shared rules page render
   through the hosted providers (identity, permissions). Add the new permissions (`releases.manage`,
   `releases.publish`, `deployments.record`, `deployments.promote`) to the hosted permission mapping if the hosted
   package maps Projects permissions to Core access.
3. Console: on each app's detail page (`apps/console/src/features/apps/app-detail-nav.ts`), add a link "Releases in
   Projects" to the unit's Project Releases page (URL built from the Projects Cloud base URL env var already used by
   Console; find it). Console shows no release data of its own (Projects owns it).
4. Community `docs/architecture/editions-feature-map.md`: rows for release units, releases, change entries,
   deployments, release notes, shared-rule applicability and guidance sync (all Shared), plus "876-managed provider
   tokens" and "Console links" (Cloud only). Wording: one line each, matching the existing rows.

## Checks

`pnpm --filter @876/projects-hosted test`, `pnpm --filter @876/console-app test -- app-detail`; Community
`pnpm check:instructions` if the feature map is referenced from instructions.
