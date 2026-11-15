# Report 03a: Client version check, names, docs, placeholder, rule

## 1. Result

Done (uncommitted working tree, no push or deploy). Client compatibility now uses SemVer versions (`0.x.y[-pre.n]`) across `x-projects-client-version` / `x-projects-min-client-version` with `MIN_CLIENT_VERSION = '0.0.0'` and exact wording from `plans/releases-and-shared-rules/guidance/mcp-tools.md`; all retired `*CLIENT_CONTRACT*` / `minClientContract` symbols and headers were removed. `RunFinalizationSnapshotV1` and `AttachmentCursorV1` were renamed (`AttachmentCursor` strips `v` and rejects cursors carrying `v`), the three target files were moved via `git mv` with headings and links updated, `releases-view.tsx` placeholder is `0.1.0`, `.agents/rules/versions.md` matches `rule-versions.md` exactly, and rule indexes/references pass `pnpm check:instructions`.

## 2. Changes

**1. Client compatibility by version (`sdk/`, `apps/api/`, `mcp/`, `cli/`, `docs/`)**
- `sdk/src/sdk-version.ts` — generated module exporting `SDK_VERSION = '0.1.0'` matching `sdk/package.json`.
- `sdk/package.json` — updated `"build"` script to regenerate `src/sdk-version.ts` from `package.json` before compiling.
- `sdk/src/client-compat.ts` — replaced the top comment with a four-line version-check summary (no history), deleted `PROJECTS_CLIENT_CONTRACT`, `MIN_SUPPORTED_CLIENT_CONTRACT`, `CLIENT_CONTRACT_HEADER`, `MIN_CLIENT_CONTRACT_HEADER`, and `parseClientContract`; added `CLIENT_VERSION_HEADER`, `MIN_CLIENT_VERSION_HEADER`, `MIN_CLIENT_VERSION`, `parseClientVersion`, and `compareVersions`; switched `ClientIdentity` to `version: string` (optional `revision`) and `clientOutdatedMessage` to `guidance/mcp-tools.md` wording.
- `sdk/src/types.ts`, `sdk/src/runtime.ts`, `sdk/src/request.ts`, `sdk/src/integration-request.ts`, `sdk/src/integration.ts`, `sdk/src/agent-daemon/http-api.ts` — added `client?: ClientIdentity` option defaulting to `{ name: 'projects-sdk', version: SDK_VERSION }` and attached `clientIdentityHeaders(runtime.client)` on requests.
- `sdk/src/types/guidance.ts` — updated stale `MIN_SUPPORTED_CLIENT_CONTRACT` comment to SemVer version wording.
- `sdk/src/client-compat.test.ts` — rewrote tests for `SDK_VERSION` (`package.json` match), `parseClientVersion`, `compareVersions` (`0.1.0-alpha.1 < 0.1.0 < 0.1.1 < 0.2.0` and precedence edge cases), `evaluateClientCompatibility`, and `clientIdentityHeaders`.
- `sdk/src/client.test.ts`, `sdk/src/resources/issues.test.ts`, `sdk/src/resources/projects.test.ts` — included `clientIdentityHeaders` derived from `SDK_VERSION` in exact fetch header assertions.
- `apps/api/src/http/middleware/client-compatibility.ts` — replaced integer contract parsing/comparison with SemVer `minVersion` (`PROJECTS_MIN_CLIENT_VERSION` env / explicit option / `MIN_CLIENT_VERSION` fallback), reading `x-projects-client-version` (with combined `x-projects-client` fallback) and responding `426` `projects/client-outdated` with `{ minimum, received, clientVersion, minVersion }`.
- `apps/api/src/application.ts` — replaced `clientContract` / `minClientContract` in `/health` with `minClientVersion`.
- `apps/api/src/http/middleware/client-compatibility.test.ts` — updated middleware test suite for SemVer versions, prerelease sorting, `PROJECTS_MIN_CLIENT_VERSION` env override, `/health` readability, and header sanitization (`not.toContain('<script>')` plus sanitized `revision`).
- `mcp/tsup.config.ts` — injected `__MCP_CLIENT_VERSION__` from `mcp/package.json`.
- `mcp/src/build-info.ts`, `mcp/src/index.ts`, `mcp/src/time-client.ts`, `mcp/src/doctor.ts` — replaced contract helpers/probes with `mcpClientVersion()`, `mcpClientIdentity()`, `fetchMinClientVersion`, and `x-projects-min-client-version` / `minClientVersion` checks on `/health`.
- `mcp/src/doctor.test.ts`, `mcp/src/build-info.test.ts` — updated `fetchMinClientContract` tests to `fetchMinClientVersion` and added unit tests verifying `mcpClientVersion()` reads `mcp/package.json` and emits version headers without contract headers.
- `cli/src/version.ts`, `cli/src/version.test.ts` — added `cliClientVersion()` (preferring `__AGENT_RUNTIME_VERSION__`, falling back to `cli/package.json`, then `MIN_CLIENT_VERSION`) and `cliClientIdentity()`, plus unit tests.
- `cli/src/projects.ts`, `cli/src/projects.test.ts`, `cli/src/integration/hook-client.ts`, `cli/src/daemon/delegations.ts`, `cli/src/daemon/api.ts`, `cli/src/daemon/index.ts`, `cli/src/daemon/operation-lock.ts` — passed `client: cliClientIdentity()` / `clientIdentityHeaders(cliClientIdentity())` for CLI API callers and updated `cli/src/projects.test.ts` exact header assertion.
- `cli/src/api-version.ts`, `cli/src/cli.ts`, `cli/src/api-version.test.ts` — replaced `minClientContract` / `clientContract` / `x-projects-min-client-contract` with `minClientVersion` / `clientVersion` / `x-projects-min-client-version` read from `mcp/package.json` and updated `inspectMcpBuildCurrency` tests.
- `docs/development/README.md`, `docs/projects/mcp-agent-guide.md` — replaced contract header/constant docs with `x-projects-client-version`, `minClientVersion`, `x-projects-min-client-version`, `MIN_CLIENT_VERSION`, and `PROJECTS_MIN_CLIENT_VERSION`.

**2. Names (`RunFinalizationSnapshot`, `AttachmentCursor`)**
- `sdk/src/run-finalization-snapshot.ts`, `apps/api/src/modules/delivery/delivery.finalization-repository.ts` — renamed `RunFinalizationSnapshotV1` → `RunFinalizationSnapshot` (`RunFinalizationSnapshot` did not already exist).
- `apps/api/src/modules/record-attachments/record-attachments.cursor.ts`, `apps/api/src/modules/record-attachments/record-attachments.service.ts`, `apps/api/src/modules/record-attachments/__tests__/record-attachments.service.test.ts` — renamed `AttachmentCursorV1` → `AttachmentCursor`, removed `v: 1` from cursor payload, rejected cursors containing `v` (and array inputs) in `decodeAttachmentCursor`, and added a regression test asserting encoded cursors omit `v` and cursors with `v: 1` throw `invalid_cursor`.

**3. Docs (`agents-docs-contract.md`, `projects-live-view.md`)**
- Ran `git mv docs/architecture/agents-docs-v2-contract.md docs/architecture/agents-docs-contract.md` and `git mv docs/architecture/projects-live-view-v2.md docs/architecture/projects-live-view.md` (neither target existed; see Deviations regarding commit `602731c5`).
- `docs/architecture/agents-docs-contract.md` — updated title `# Agents, instructions and Progressive Docs — shared contract` and `## Progressive Docs (W4)`, preserving quoted branch name `feat/agents-docs-v2` on line 11.
- `docs/architecture/projects-live-view.md` — updated title to `# Live view`.
- `README.md`, `docs/history/FREEZE.md` — updated links to `docs/architecture/agents-docs-contract.md`.

**4. Release placeholder**
- `src/features/projects/releases/releases-view.tsx` — changed placeholder on line 120 from `"v1.0.0"` to `"0.1.0"`.

**5. Rule & indexes**
- Ran `git mv .agents/rules/unversioned-defaults.md .agents/rules/versions.md` (see Deviations regarding commit `602731c5`) and overwrote `.agents/rules/versions.md` with the exact contents of `plans/releases-and-shared-rules/guidance/rule-versions.md` (`diff -u` empty).
- `.agents/rules/identity/index.md`, `.agents/rules/module-settings.md` — updated links/references to `versions.md`.
- `.agents/rules/code/index.md` — added row `| adding or changing a version, manifest format, API prefix, or anything named *Version | [versions.md](../versions.md) |`.

## 3. Checks

- `pnpm --dir sdk exec vitest run` → exit 0 (`Test Files 216 passed (216)`, `Tests 2094 passed (2094)`) → `observed` (after all SDK edits; an earlier run concurrent with MCP Vitest and `tsc` had 3 5000ms timeouts in `boundaries.test.ts`, `issue-dependencies.test.ts`, and `issue-relations.test.ts`, all of which passed sequentially here).
- `pnpm --dir apps/api exec vitest run src/http/middleware src/modules/host-services/host-services.test.ts src/modules/record-attachments/__tests__` → exit 0 (`Test Files 6 passed (6)`, `Tests 95 passed (95)`) → `observed` (scoped unit/router suites only; broader API suites and Postgres integration suites were `not-run`).
- `pnpm --dir mcp exec vitest run` → exit 0 (`Test Files 82 passed (82)`, `Tests 793 passed (793)`) → `observed` (full MCP suite prior to tightening assertion in `mcp/src/build-info.test.ts`).
- `pnpm --dir mcp exec vitest run src/build-info.test.ts src/doctor.test.ts` → exit 0 (`Test Files 2 passed (2)`, `Tests 14 passed (14)`) → `observed` (after final edit to `mcp/src/build-info.test.ts`).
- `pnpm --dir cli exec vitest run src/api-version.test.ts src/version.test.ts src/cli.test.ts src/projects.test.ts src/daemon/api.test.ts src/delegation.test.ts src/integration/hook-lineage.test.ts src/integration/hook-notices.test.ts` → exit 0 (`Test Files 8 passed (8)`, `Tests 85 passed (85)`) → `observed` (after final CLI edits).
- `pnpm --dir cli exec vitest run src/daemon/delegations.test.ts` → exit 0 (`Test Files 1 passed (1)`, `Tests 28 passed (28)`) → `observed` (sequential run after an earlier multi-file run failed 2 timeout-sensitive `nextEvent`/`launch.json` tests under parallel worker load; remaining CLI test files outside these 9 were `not-run`).
- `cd mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` → exit 2 with 1 pre-existing error at `mcp/src/handlers.delivery.test.ts:1616:7` (`docsTier1Gate` on `development-tracking-policy` return type; 0 errors in our touched `mcp/` and `cli/` files) → `observed`.
- Root `pnpm vitest run ...` (from brief) → `could-not-run-here` directly (root `vitest.config.ts` uses `jsdom`, `include: ['src/**/*.{test,spec}.{ts,tsx}']`, and `exclude: ['apps/api/**']`; covered by the package-scoped `pnpm --dir <pkg> exec vitest run` runs above).
- Web app, `apps/api`, and `sdk` `tsc` → `not-run` (disallowed on main host per `00-shared-rules.md` OOM constraint).
- `pnpm check:instructions` → exit 0 (`Instruction hygiene passed: 53 rule files, 6 indexes, 0 local instruction files.`) → `observed`.
- `grep -rnE "RunFinalizationSnapshotV1\b|AttachmentCursorV1\b|PROJECTS_CLIENT_CONTRACT|MIN_SUPPORTED_CLIENT_CONTRACT|CLIENT_CONTRACT_HEADER|MIN_CLIENT_CONTRACT_HEADER|minClientContract|clientContract|x-projects-client-contract|x-projects-min-client-contract|agents-docs-v2-contract|projects-live-view-v2|unversioned-defaults" --exclude-dir=node_modules --exclude-dir=dist --exclude-dir=.next --exclude-dir=prisma/migrations apps sdk mcp cli src .agents README.md docs/history/FREEZE.md docs/architecture docs/development docs/projects` → exit 1 / 0 matches → `observed` (`plans/` and `docs/implementation/standalone-decoupling/inventory.json` excluded per brief).

## 4. Deviations

- **Checkout path:** Brief `03a` named worktree `/root/projects/876-projects-release-plan`, which does not exist on this host. Per `00-shared-rules.md` ("Community work happens in `/root/projects/876-projects` on `feature/releases-and-shared-rules`"), all work was performed in `/root/projects/876-projects` on `feature/releases-and-shared-rules`.
- **Test runner invocation:** Ran `pnpm --dir <pkg> exec vitest run ...` per package rather than root `pnpm vitest run ...` because root `vitest.config.ts` sets `jsdom`, only includes `src/**/*.{test,spec}.{ts,tsx}`, and explicitly excludes `apps/api/**`.
- **SDK default client & extra tests:** Wired `clientIdentityHeaders` through `sdk/src/request.ts`, `sdk/src/runtime.ts`, `sdk/src/integration-request.ts`, `sdk/src/agent-daemon/http-api.ts`, and all CLI SDK/daemon HTTP entrypoints so every client (`projects-sdk`, `projects-mcp`, `projects-cli`) sends its own `package.json` version; updated exact header assertions in `sdk/src/client.test.ts`, `sdk/src/resources/issues.test.ts`, `sdk/src/resources/projects.test.ts`, and `cli/src/projects.test.ts` to derive expected headers from `SDK_VERSION` / `cliClientIdentity()` instead of hardcoding version strings, and added unit tests in `mcp/src/build-info.test.ts` and `cli/src/version.test.ts`.
- **Index commit of `git mv` renames:** Running `git mv` staged the three file renames in the index; an external/coordinator commit `602731c5` at `16:38:39` UTC on `feature/releases-and-shared-rules` committed those three already-staged renames alongside verification/decision reports. All content modifications across the working tree (including `.agents/rules/versions.md`, `docs/architecture/agents-docs-contract.md`, and `docs/architecture/projects-live-view.md`) remain uncommitted in the working tree.
- **Additional docs & rules:** Updated `docs/development/README.md` and `docs/projects/mcp-agent-guide.md` where they documented removed `CLIENT_CONTRACT` / `minClientContract` symbols and headers, and updated the `unversioned-defaults.md` reference in `.agents/rules/module-settings.md` so `pnpm check:instructions` passed.
- **Unsafe-header test assertion:** In `apps/api/src/http/middleware/client-compatibility.test.ts`, replaced `.not.toContain('<')` with `.not.toContain('<script>')` plus `details.revision === 'scriptalert1/script'` because `MCP_UPDATE_INSTRUCTION` (`guidance/mcp-tools.md`) literally contains `pnpm --dir <repo> agent-tools:build`.

## 5. TODO(guidance)

None (client outdated copy was taken verbatim from `plans/releases-and-shared-rules/guidance/mcp-tools.md` § "Outdated client", and `.agents/rules/versions.md` was copied verbatim from `plans/releases-and-shared-rules/guidance/rule-versions.md`).

## 6. Findings

- **Pre-existing MCP type error:** `mcp/src/handlers.delivery.test.ts:1616:7` fails `tsc --noEmit` because `docsTier1Gate` is absent from the `development-tracking-policy` response type (`TS2353`). Outside `03a` scope; left untouched.
- **Unrelated dirty files in working tree:** `sdk/src/shared/core/types/provisioning-policy.ts` and `sdk/src/shared/core/types/provisioning.ts` show local unstaged modifications (timestamps `16:27:37`/`16:27:39` UTC; verified via conversation transcript that this session never edited them). Outside `03a` scope (Core-owned types); left untouched.
- **Remaining non-brief `V1` / `v2` occurrences:** `sdk/src/run-finalization-snapshot.ts` retains internal Zod schema/field `runFinalizationSnapshotV1Schema` / `snapshotVersion: z.literal(1)` (persistence schema, not part of `RunFinalizationSnapshotV1` type rename per `03a`), `mcp/src/vocabulary-instructions.test.ts:15` has test description `'vocabulary resource (agents-docs v2)'`, and `docs/architecture/agents-docs-contract.md:11` preserves quoted branch name `feat/agents-docs-v2`.
- **Untested CLI daemon HTTP callers:** While `cli/src/daemon/index.ts`, `cli/src/daemon/operation-lock.ts`, and `cli/src/integration/hook-client.ts` were updated to pass `cliClientIdentity()`, only `cli/src/projects.test.ts`, `cli/src/daemon/api.test.ts`, `cli/src/daemon/delegations.test.ts`, and `cli/src/integration/hook-lineage.test.ts` were executed; `daemon/index.ts` and `operation-lock.ts` were not run under a live HTTP header assertion test.
