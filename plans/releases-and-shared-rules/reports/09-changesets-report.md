# Phase 09: Changesets in both repositories — Report

## 1. Result

Done. Configured `@changesets/cli` (`3.0.3`), `.changeset/config.json`, `.changeset/README.md`, `.agents/rules/releases.md`, `.agents/rules/code/index.md`, and the root `"changeset": "changeset"` script in both `/root/projects/876-projects` (`feature/releases-and-shared-rules`) and `/root/projects/876-releases-wt` (`feat/releases-and-shared-rules`). Reset Community package versions (`package.json`, `apps/api/package.json`, `sdk/package.json`, `mcp/package.json`, `cli/package.json`) and Monorepo `@876/projects-hosted` (`packages/projects-hosted/package.json`) to `0.0.0`, updated `sdk/src/sdk-version.ts`, switched `mcp/src/server.ts` and `mcp/src/protocol.test.ts` off hardcoded `'0.2.0'` onto package version reads, verified `check:instructions` in both repos, verified SDK/MCP/CLI unit tests in Community, and verified `changeset status` and `changeset version --snapshot test` in isolated scratch copies before deleting them.

## 2. Changes

### Community (`/root/projects/876-projects`)
- `package.json` — added `@changesets/cli` (`3.0.3`) to `devDependencies`, added `"changeset": "changeset"` script, reset `"version"` from `"0.1.0"` to `"0.0.0"`.
- `pnpm-lock.yaml` — updated lockfile for `@changesets/cli@3.0.3`.
- `.changeset/config.json` — created changesets configuration with `baseBranch: "main"`, `commit: false`, `access: "restricted"`, `updateInternalDependencies: "patch"`, `privatePackages: { "version": true, "tag": true }`.
- `.changeset/README.md` — created 3-line pointer to `.agents/rules/releases.md`.
- `.agents/rules/releases.md` — copied verbatim from `plans/releases-and-shared-rules/guidance/rule-releases.md`.
- `.agents/rules/code/index.md` — added trigger row linking `../releases.md`.
- `apps/api/package.json` — reset `"version"` from `"0.1.0"` to `"0.0.0"`.
- `sdk/package.json` — reset `"version"` from `"0.1.0"` to `"0.0.0"`.
- `sdk/src/sdk-version.ts` — regenerated `SDK_VERSION = '0.0.0'` from `sdk/package.json`.
- `mcp/package.json` — reset `"version"` from `"0.2.0"` to `"0.0.0"`.
- `mcp/src/server.ts` — replaced hardcoded `'0.2.0'` in `new McpServer(...)` with `mcpClientVersion()` from `./build-info.js`.
- `mcp/src/protocol.test.ts` — replaced hardcoded `'0.2.0'` assertions with `mcpPackageVersion` read from `mcp/package.json`.
- `cli/package.json` — reset `"version"` from `"0.1.0"` to `"0.0.0"`.

### Monorepo (`/root/projects/876-releases-wt`)
- `package.json` — added `@changesets/cli` (`3.0.3`) to `devDependencies` and `"changeset": "changeset"` script.
- `pnpm-lock.yaml` — updated lockfile for `@changesets/cli@3.0.3`.
- `.changeset/config.json` — created identical changesets configuration.
- `.changeset/README.md` — created 3-line pointer to `.agents/rules/releases.md`.
- `.agents/rules/releases.md` — copied verbatim from Community `plans/releases-and-shared-rules/guidance/rule-releases.md`.
- `.agents/rules/code/index.md` — added trigger row linking `../releases.md`.
- `packages/projects-hosted/package.json` — reset `"version"` from `"0.0.1"` to `"0.0.0"`.

### Pre-push / commit check scripts
- Neither repository has a local pre-push or general commit check script under `scripts/` or `.githooks/` (only `.githooks/commit-msg`, which invokes `scripts/check-ai-attribution.mjs --message-file "$1"` for commit-message attribution checks). No hook file was modified.

### `0.1.0` / `0.2.0` tests and build-time version readers audited in Community
- Build-time / source version readers confirmed compatible with `0.0.0`:
  - `mcp/src/build-info.ts` (`mcpClientVersion()`) and `mcp/tsup.config.ts` (`__MCP_CLIENT_VERSION__`): read `mcp/package.json` `version` and validate via `parseClientVersion` (`MIN_CLIENT_VERSION = '0.0.0'`).
  - `cli/src/version.ts` (`cliClientVersion()`) and `cli/tsup.config.ts` (`__AGENT_RUNTIME_VERSION__`): read `cli/package.json` `version` and validate via `parseClientVersion`.
  - `sdk/package.json` `build` script: writes `sdk/src/sdk-version.ts` (`SDK_VERSION`) from `sdk/package.json`.
- Tests asserting `0.1.0` / `0.2.0`:
  - `mcp/src/protocol.test.ts`: asserted `client.getServerVersion()` had `version: '0.2.0'` → changed to read `mcp/package.json` `version`.
  - `mcp/src/build-info.test.ts`, `cli/src/version.test.ts`, `sdk/src/client-compat.test.ts` (`matches SDK_VERSION to package.json version`): already read `package.json` directly.
  - Other `0.1.0`/`0.2.0` occurrences (`sdk/src/client-compat.test.ts`, `apps/api/src/http/middleware/client-compatibility.test.ts`, `apps/api/src/modules/releases/__tests__/*.test.ts`, `cli/src/api-version.test.ts`, `cli/src/daemon/**/*.test.ts`, `mcp/src/delegate-tools.test.ts`, `sdk/src/docs-classify.test.ts`, `sdk/src/resources/releases.test.ts`) are synthetic SemVer/fixture test inputs, not assertions on package manifest versions.
  - Note: `cli/src/daemon/runtimes/t3.ts` line 66 still passes a hardcoded `version: '0.1.0'` to `new Client({ name: '876-projects', version: '0.1.0' })` when connecting to T3; left untouched as it is not a test or build-time package version reader.

## 3. Checks

- `pnpm --dir /root/projects/876-projects check:instructions` → passed (`Instruction hygiene passed: 54 rule files, 6 indexes, 0 local instruction files.`) → observed.
- `pnpm --dir /root/projects/876-releases-wt check:instructions` → passed (`Instruction hygiene passed: 67 rule files, 7 indexes, 10 local instruction files.`) → observed.
- `diff -u /root/projects/876-projects/plans/releases-and-shared-rules/guidance/rule-releases.md /root/projects/876-projects/.agents/rules/releases.md && diff -u ... /root/projects/876-releases-wt/.agents/rules/releases.md` → exit 0 (`RULE_FILES_EXACT_MATCH`) → observed.
- `pnpm --dir /root/projects/876-projects --filter @876/projects test` → passed (`217 passed (217)` files, `2103 passed (2103)` tests) → observed.
- `pnpm --dir /root/projects/876-projects --filter @876/projects-mcp test` → passed (`82 passed (82)` files, `795 passed (795)` tests) → observed.
- `pnpm --dir /root/projects/876-projects --filter @876/agent-runtime test` → passed (`97 passed (97)` files, `1115 passed | 1 skipped (1116)` tests) → observed.
- `cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` → exit 2 with 1 pre-existing error in `src/handlers.delivery.test.ts:1614` (`'docsTier1Gate' does not exist in type ...`); 0 errors in `src/server.ts` or `src/protocol.test.ts` → observed.
- `pnpm --dir /root/projects/876-projects changeset status` (live tree, no `.changeset/*.md`) → exit 1 (`Some packages have been changed but no changesets were found. Run changeset add to resolve this error.`) → observed (expected `@changesets/cli` behavior when packages changed vs `baseBranch: "main"` and no changeset exists yet).
- `pnpm --dir /root/projects/876-releases-wt changeset status` (live tree, no `.changeset/*.md`) → exit 1 (`Some packages have been changed but no changesets were found. Run changeset add to resolve this error.`) → observed (expected `@changesets/cli` behavior when packages changed vs `baseBranch: "main"` and no changeset exists yet).
- Scratch-copy check (Community, leaf package `@876/projects-mcp`, invoked via `changeset` binary directly in scratch dir, then deleted):
  - `changeset status` → exit 0:
    ```
    Packages to be bumped:
    - patch
      - @876/projects-mcp
    ```
  - `changeset version --snapshot test` → exit 0; updated only `mcp/package.json` (`"0.2.0"` in git HEAD / `"0.0.0"` in working tree → `"0.0.0-test-20261115174826"`) and generated `mcp/CHANGELOG.md` in scratch → observed, scratch deleted.
- Scratch-copy check (Community, shared dependency `@876/projects`, invoked via `changeset` binary directly in scratch dir, then deleted):
  - `changeset status` → exit 0:
    ```
    Packages to be bumped:
    - patch
      - @876/agent-runtime
      - @876/projects
      - @876/projects-api
      - @876/projects-app
      - @876/projects-mcp
    ```
  - `changeset version --snapshot test` → exit 0; bumped `@876/projects` and its workspace dependents (`@876/agent-runtime`, `@876/projects-api`, `@876/projects-app`, `@876/projects-mcp`) to `0.0.0-test-20261115174755` → observed, scratch deleted.
- Scratch-copy check (Monorepo, leaf package `@876/projects-hosted-app`, invoked via `changeset` binary directly in scratch dir with isolated `git init -b main`, then deleted):
  - `changeset status` → exit 0:
    ```
    Packages to be bumped:
    - patch
      - @876/projects-hosted-app
    ```
  - `changeset version --snapshot test` → exit 0; updated only `apps/projects/package.json` (`"0.0.0"` → `"0.0.0-test-20261115174846"`) → observed, scratch deleted.
- Scratch-copy check (Monorepo, shared package `@876/projects-hosted`, invoked via `changeset` binary directly in scratch dir with isolated `git init -b main`, then deleted):
  - `changeset status` → exit 0:
    ```
    Packages to be bumped:
    - patch
      - @876/api
      - @876/console-app
      - @876/invoice-app
      - @876/projects-hosted
    ```
  - `changeset version --snapshot test` → exit 0; updated `apps/api/package.json`, `apps/console/package.json`, `apps/invoice/package.json`, and `packages/projects-hosted/package.json` (`"0.0.0"` → `"0.0.0-test-20261115174840"`) → observed, scratch deleted.
- `pnpm --dir /root/projects/876-releases-wt --filter @876/projects-hosted test` → 156 files passed (1622 tests), 2 suites failed (`src/extensions/cloud-modules-api.test.ts`, `src/extensions/mcp.test.ts` missing `packages/projects-customers/src/generated/prisma/client.js`) → observed.
- `pnpm --dir /root/projects/876-projects --filter @876/projects build` → cancelled after `sdk/src/sdk-version.ts` was regenerated (`rm -rf dist` also ran before cancelling `tsc -p tsconfig.build.json` per host `tsc` memory constraint in `00-shared-rules.md`) → partial / cancelled.

## 4. Deviations

- In the scratch-copy checks, invoked `<repo>/node_modules/.bin/changeset` directly rather than `pnpm changeset` inside the scratch directory because `pnpm` v11 attempted to reinstall `node_modules` when `node_modules` was omitted or symlinked in the scratch directory (and the host only had 2.5G free disk space).
- Also ran `changeset version --snapshot test` in scratch copies for a leaf package (`@876/projects-mcp` / `@876/projects-hosted-app`) in addition to shared packages (`@876/projects` / `@876/projects-hosted`) so both single-package and dependent-propagation behavior are directly observed.
- Cancelled `pnpm --filter @876/projects build` after it regenerated `sdk/src/sdk-version.ts` and cleared `sdk/dist` because its `tsc -p tsconfig.build.json` step runs SDK `tsc` on the main host (disallowed by `00-shared-rules.md`).
- Updated `mcp/src/server.ts` alongside `mcp/src/protocol.test.ts` so `McpServer` reads `mcpClientVersion()` instead of returning a hardcoded `'0.2.0'` string that no longer matched `mcp/package.json`.

## 5. TODO(guidance)

None.

## 6. Findings

- Pre-existing Community `mcp` typecheck failure in `/root/projects/876-projects/mcp/src/handlers.delivery.test.ts:1614` (`docsTier1Gate` is not a known property on `projects.development-tracking-policy`).
- Pre-existing Monorepo `@876/projects-hosted` test failure in `/root/projects/876-releases-wt/packages/projects-hosted/src/extensions/cloud-modules-api.test.ts` and `mcp.test.ts` due to ungenerated Prisma client at `packages/projects-customers/src/generated/prisma/client.js`.
- `/root/projects/876-projects/cli/src/daemon/runtimes/t3.ts:66` instantiates `new Client({ name: '876-projects', version: '0.1.0' })` with a literal `'0.1.0'` rather than `cliClientVersion()`.
- Other concurrent edits were present in `/root/projects/876-projects` during this run (`apps/api/src/http/errors.ts`, `apps/api/src/modules/releases/*`, `mcp/src/format.ts`, `sdk/src/preferences/*`, `sdk/src/types.ts`, `src/features/decisions/decision-record-view.tsx`); left untouched.
