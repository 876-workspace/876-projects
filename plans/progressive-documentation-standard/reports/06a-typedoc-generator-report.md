# 06a — TypeDoc Generator Report

## Confirm First Findings

1. **Collector → Server Reference Flow (`mcp/src/docs-collectors.ts`, `apps/api/src/modules/docs/docs.collectors.ts`, `apps/api/src/modules/docs/docs.generators.ts`)**:
   - **OpenAPI / Single-Page Reference Flow**: `collectDocsSnapshot` in `mcp/src/docs-collectors.ts` reads the bounded entry file, invokes the registered collector (`collectOpenApi`), redacts credentials via `redactContract`, computes `fingerprintJsonContract('collector-snapshot', payload)`, and validates the envelope against `docsCollectorSnapshotSchema`. On the server, `collectReference` (`apps/api/src/modules/docs/docs.collectors.ts`) validates paths and fingerprint, resolves publication evidence, resolves or upserts the target `SoftwareEntity` (`http-api`), stores the canonical snapshot via `repository.storeSnapshot`, ensures the `api` parent page, `api/reference` page, and `openapi` section (`owner: 'generated-openapi'`) via `repository.ensureReferenceSection`, and refreshes the section inside `repository.withCatalogRefresh` using `refreshGeneratedSections` (`apps/api/src/modules/docs/docs.generators.ts`) and `repository.refreshSection` (`apps/api/src/modules/docs/docs.generators.repository.ts`).
   - **Unit-Page Reference Flow (`statistics` / `typedoc`)**: Unit-producing collectors store the snapshot via `repository.storeSnapshot` and run inside `repository.withCatalogRefresh`. Instead of rendering one monolithic markdown section, they resolve source path owners via `ownerEntitiesForPaths`, prepare per-unit pages (`fields` section holding a ```` ```json ```` block plus authored template prose sections `section-1`..`section-N`), and publish each changed unit's `fields` section through the same `repository.refreshSection` write path (updating `DocsSection`, upserting `DocsGeneratedSource`, refreshing `DocsSearchDocument`, and creating a published `DocsRevision` and `DocsPublication`).
   - **Generator Ownership vs. Agent Co-authoring**: `DocsSection.owner` records section ownership paired with `DocsGeneratedSource` (`generator`, `generatorVersion`, `snapshotJson`, `sourceFingerprint`). Because `docs_write` (`writeUnits` in `docs.unit-publication.repository.ts` and `applyPatch` in `docs.apply.ts`) rejects sections whose `owner.startsWith('generated-')`, `typedoc` unit pages use `owner: 'hybrid'` (with `generatedSource.generator: 'typedoc'`) on their `fields` section so both `collectReference` and `docs_write` can update their respective fields without ownership rejection.
   - **Required Registration Sites for a New Collector Key**:
     - `docsCollectorSnapshotSchema` (and `typedocSnapshotSchema`) in `sdk/src/types/docs-collectors.ts`
     - `DEFAULT_DOCS_COLLECTORS` and `collectTypedoc` in `mcp/src/docs-collectors.ts`
     - `DOCS_TOOL_TEXT.docsCollectReference` in `mcp/src/docs-tool-text.ts` and the `collector` enum in `mcp/src/docs-collector-tools.ts`
     - `collectReference` in `apps/api/src/modules/docs/docs.collectors.ts`, `refreshGeneratedTypedoc` in `apps/api/src/modules/docs/docs.generators.ts`, and `prepareTypedocReferences` / `ensureTypedocReference` / `updateTypedocPackageVersions` in `apps/api/src/modules/docs/docs.collectors.repository.ts`.

2. **TypeDoc Format Version & SDK Fixture**:
   - TypeDoc JSON output (`typedoc --json`, TypeDoc 0.25–0.28) emits `"schemaVersion": "2.0"` (major version `2`). `collectTypedoc` checks the major version against `2` (`expected 2.x`) and throws `Unsupported TypeDoc version {found}; expected 2.x` on mismatch.
   - A trimmed TypeDoc 2.0 fixture representing `@876/projects` (`sdk/src/resources/releases.ts` and `sdk/src/resources/guidance.ts`) was constructed and used in the unit tests.

3. **`DOC_GENERATOR_NAMES`**:
   - Confirmed `typedoc` was already present in `DOC_GENERATOR_NAMES` and `GENERATOR_OWNER` in `sdk/src/doc-generator-contracts.ts`.

---

## Implementation Summary

- **Step 1 — Schema (`sdk/src/types/docs-collectors.ts`)**:
  - Added `typedocSnapshotSchema` (and exported `TypedocSnapshot`) with strict bounds: 200 resources, 100 methods per resource, 200 object attributes per resource, and 100 parameters per method.
  - Added the `collectorKey: z.literal('typedoc')` branch to `docsCollectorSnapshotSchema`.
- **Step 2 — Client Collector (`mcp/src/docs-collectors.ts`)**:
  - Implemented `collectTypedoc(text, context)` and registered `{ key: 'typedoc', version: '1', collect: ... }` in `DEFAULT_DOCS_COLLECTORS` (with an 8 MB entry read bound in `collectDocsSnapshot`).
  - Validates the TypeDoc schema major version (`2.x`), extracts `package: { name, version }`, identifies exported resource classes/interfaces/objects-of-functions/resource factories, derives `object` attributes from the type returned most often across the resource's methods (unwrapping `Promise<T>` and `Result<T>`) with fallback to public class properties, and flattens nested parameter fields as `parent.child`.
- **Steps 3, 4 & 5 — Server Refresh, Package Version & Idempotence (`apps/api/src/modules/docs/docs.collectors.ts`, `docs.generators.ts`, `docs.collectors.repository.ts`)**:
  - Added `typedoc` path validation and catalog refresh dispatch in `collectReference`.
  - Implemented `prepareTypedocReferences`, `ensureTypedocReference`, and `updateTypedocPackageVersions` in `docs.collectors.repository.ts` and `refreshGeneratedTypedoc` in `docs.generators.ts`.
  - Upserts one `sdk-resource` page per resource and one `sdk-method` page per method via `refreshSection`, creating new pages with `unitStatus: 'draft'` and attaching them to the Package entity that owns `source` (failing with `projects/docs-unit-owner-not-found` when unowned).
  - Sets only generator-owned fields (`name`, `package`, `object`, `methods` on `sdk-resource`; `resource`, `signature`, `parameters`, `returns` on `sdk-method`) while preserving agent-owned fields (`description`, `events`, `errors`, `examples`, `since`, etc.) and authored prose sections on existing pages.
  - Updates `attributes.version` on the owning Package entity when `package.version` is non-null.
  - Skips all writes and returns `refreshed: false` when the snapshot fingerprint and section state are unchanged.
- **Step 6 — Tool Text (`mcp/src/docs-tool-text.ts`, `mcp/src/docs-collector-tools.ts`)**:
  - Added `DOCS_TOOL_TEXT.docsCollectReference.typedoc` with the exact wording from `guidance/agent-text.md` §3 and added `'typedoc'` to the `docs_collect_reference` `collector` enum.

---

## Verification Commands & Observed Results

1. **SDK Types Vitest Suite**:
   - Command: `pnpm --filter @876/projects exec vitest run src/types`
   - Result: Exit code `0` — `8 passed (8)` test files, `105 passed (105)` tests (`sdk/src/types/docs-collectors.test.ts` verified `typedocSnapshotSchema` and `docsCollectorSnapshotSchema` including resource, method, attribute, and parameter bounds).

2. **MCP Collectors Vitest Suite**:
   - Command: `pnpm --filter @876/projects-mcp exec vitest run src/docs-collectors.test.ts`
   - Result: Exit code `0` — `1 passed (1)` test file, `14 passed (14)` tests (verified `collectTypedoc` on the `@876/projects` TypeDoc 2.0 fixture, most-returned type unwrapping, nested parameter flattening as `parent.child`, `collectDocsSnapshot` registration, and unsupported TypeDoc major version rejection).

3. **API Collectors Vitest Suite**:
   - Command: `pnpm --filter @876/projects-api exec vitest run src/modules/docs/__tests__/docs.collectors.test.ts`
   - Result: Exit code `0` — `1 passed (1)` test file, `20 passed (20)` tests (verified creating `sdk-resource` and `sdk-method` draft pages with generator-owned fields, setting `attributes.version` on the owning Package entity, preserving agent-owned `description`, `examples`, `since`, and prose across `signature` refreshes, idempotent second collection writing nothing, and `projects/docs-unit-owner-not-found` on unowned sources).

---

## Fix pass 1

### Root Cause

1. **Unbounded expanded reflection types in `collectTypedoc` (`mcp/src/docs-collectors.ts`)**:
   - When real TypeDoc 0.28 (`schemaVersion: "2.0"`) runs over `sdk/src/resources/docs.ts`, methods returning or accepting Zod-inferred schemas (`z.infer<typeof ...>` / `request(..., schema)`) emit anonymous `reflection` type nodes (`declaration.name === "__type"`) with deeply expanded object and union trees.
   - `formatTypeDocType` formatted these inline reflections without a length bound, producing strings up to 3,733 characters for 5 `methods[].returns.type` fields (`docs.approve`, `docs.checkUnits`, `docs.page`, `docs.pageByKey`, `docs.reviewDraft`) and 2 `methods[].parameters[].type` fields (`docs.collect` parameters `input` and `input.snapshot`), which exceeded the 2,000-character bound in `typedocSnapshotSchema` (`sdk/src/types/docs-collectors.ts`).
2. **Source path resolution from real TypeDoc `files.entries` / `sources[].url`**:
   - Real TypeDoc 0.28 emitted `sources[].fileName` relative to the common ancestor directory across the TypeScript program (`projects/876-projects/sdk/src/resources/docs.ts`), while recording the repository-relative path (`sdk/src/resources/docs.ts`) in `files.entries` and `sources[].url`.

### Fix Applied

- In `mcp/src/docs-collectors.ts`:
  - Added `declaredTypeName`, `boundText`, and `formatBoundedTypeDocType` (with recursion depth guard and deterministic truncation with `...` at the 2,000-character type bound and 4,000-character signature bound, while preferring declared non-`__` type names when present and preserving identical output for short types).
  - Added `resolveTypeDocSourcePath` to match `sources[].fileName` against `files.entries` (and fallback git blob URLs) so repository-relative paths (`sdk/src/resources/docs.ts`) are emitted.
- Added the trimmed real TypeDoc 0.28 fixture `mcp/src/__fixtures__/docs/docs-resource-typedoc.json` (186.7 KB, under the 300 KB limit, retaining all 21 `createDocsResource` methods including all 5 methods with >2,000-char return types and `collect` with >2,000-char parameter types) and added a test in `mcp/src/docs-collectors.test.ts` verifying bounded types, method count (`21`), object attributes (`8`), and a stable second run.

### Observed Commands & Results

1. **Real TypeDoc Output Verification**:
   - Command: `node -C projects-source --import tsx -e "import { readFileSync } from 'node:fs'; import { collectTypedoc } from './mcp/src/docs-collectors.ts'; const res = collectTypedoc(readFileSync('/tmp/claude-0/-root-projects-876-projects/1d410914-6dc9-4e56-bf7e-9fcfcc0af4cb/scratchpad/typedoc/docs-resource.json', 'utf8')); console.log(res.package, res.resources[0].name, res.resources[0].methods.length, res.resources[0].object.length);"`
   - Result: Exit code `0` — `{ name: '@876/projects', version: null } docs 21 8` (all 21 `sdk-method` entries and 1 `sdk-resource` entry with 8 `DocsPageDetail` attributes collected; max `returns.type` and `parameters[].type` length bounded at `2000`, `source` normalized to `sdk/src/resources/docs.ts`).

2. **SDK Types Vitest Suite**:
   - Command: `pnpm --filter @876/projects exec vitest run src/types`
   - Result: Exit code `0` — `8 passed (8)` test files, `105 passed (105)` tests.

3. **MCP Collectors Vitest Suite**:
   - Command: `pnpm --filter @876/projects-mcp exec vitest run src/docs-collectors.test.ts`
   - Result: Exit code `0` — `1 passed (1)` test file, `15 passed (15)` tests.

4. **API Collectors Vitest Suite**:
   - Command: `pnpm --filter @876/projects-api exec vitest run --maxWorkers=2 src/modules/docs/__tests__/docs.collectors.test.ts`
   - Result: Exit code `0` — `1 passed (1)` test file, `20 passed (20)` tests.

## Orchestrator review (attempt 1)

Built by agy on Gemini 4 Argon high; one fix pass on agy3. The first version passed its own tests but threw on real TypeDoc output: the orchestrator ran TypeDoc 0.28 (schema 2.0) over `sdk/src/resources/docs.ts` on the second server and the collector rejected 7 type strings longer than 2000 characters (the worker's fixture was hand-written). The fix bounds type text, and a trimmed real fixture (`mcp/src/__fixtures__/docs/docs-resource-typedoc.json`, 187 KB) now backs the test. Re-run by the orchestrator (observed): the collector on the full real file yields 1 resource and 21 methods, a stable second run, longest type text 2000; SDK `src/types` 105 passed; MCP `docs-collectors` 15 passed; API `docs.collectors` 20 passed; eslint clean; `git diff --check` clean. Known gaps: `package.version` is null for this entry point; truncated types end in an ellipsis; no whole-SDK run was done (host memory). Not run: type-checks (host OOM) and DB integration tests (Docker socket denied).
