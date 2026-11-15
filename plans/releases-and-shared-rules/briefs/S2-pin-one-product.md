# S2: one product consumes packages by version (inside the monorepo)

**Worker:** Codex Sol high. Monorepo. D16 Stage 2. Start with Invoice.

## Do

1. Each `@876/*` dependency of `apps/invoice` changes from `workspace:*` to the exact released version (`0.x.y`) of
   that package, installed from its release tarball (`file:` to a `vendor/packages/` folder with sha256 recorded, the
   pattern of `vendor/projects-sdk/`) or from GitHub Packages if the user has approved a registry.
2. Fix every import that only worked through workspace linking (non-exported paths): export what is needed from the
   package and release it, or stop using it.
3. Invoice's bill of materials now shows `registry` (or `tarball`) sources; `release status` shows Invoice behind when a
   package releases.
4. Note: Phase 07's local dependency guard (I39) must allow the `vendor/packages` tarballs (inside the repository).

## Checks

Invoice builds and its tests pass on the pinned versions; changing `packages/billing` source no longer changes Invoice's
build output until Invoice adopts a new version.
