# Phase 09: Changesets in both repositories

**Worker:** Argon high. **Branches:** Community `feature/releases-and-shared-rules`; monorepo `feat/releases-and-shared-rules`
in `/root/projects/876-releases-wt`. Read `00-shared-rules.md` first. Decisions: D05, D06.

## Both repositories

1. `pnpm add -Dw @changesets/cli` (the only new dependency of this run).
2. `.changeset/config.json`:
   ```json
   {
     "$schema": "https://unpkg.com/@changesets/config/schema.json",
     "changelog": "@changesets/cli/changelog",
     "commit": false,
     "fixed": [],
     "linked": [],
     "access": "restricted",
     "baseBranch": "main",
     "updateInternalDependencies": "patch",
     "privatePackages": { "version": true, "tag": true },
     "ignore": []
   }
   ```
3. `.changeset/README.md`: three lines pointing to `.agents/rules/releases.md`.
4. `.agents/rules/releases.md` = `plans/releases-and-shared-rules/guidance/rule-releases.md` (Community plan folder)
   exactly; add a row to `.agents/rules/code/index.md`: trigger "finishing a change to a package, app or service, or
   preparing, publishing or deploying a release".
5. Root script `"changeset": "changeset"`. Pre-push check: if the repository has a local pre-push or commit check script
   (look under `scripts/` and `.githooks/`), add `pnpm changeset status --since=origin/main || true` with a one-line
   comment that it only reports (D17). Do not add a blocking check.
6. `pnpm check:instructions` where it exists.

## Community only

Set `version` to `0.0.0` in `package.json`, `apps/api/package.json`, `sdk/package.json`, `mcp/package.json`,
`cli/package.json` (D05; nothing was released). Search for code that reads these versions at build time
(`mcp/src/build-info.ts`, `cli/src/version.ts`) and confirm it still works; list any test asserting `0.1.0`/`0.2.0` and
change it to read the package version instead of a literal.

## Monorepo only

Nothing to reset (`0.0.0` already; `@876/projects-hosted` `0.0.1` → `0.0.0`).

## Checks

`pnpm changeset status` runs without error in both; a throwaway changeset for one package followed by
`pnpm changeset version --snapshot test` in a scratch copy shows only that package (and dependents' internal ranges)
changing — report the output, then delete the scratch copy.
