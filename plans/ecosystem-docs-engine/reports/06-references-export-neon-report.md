# Phase 6 Report: Generated references feed the new components; Markdown export and llms.txt with visibility enforcement

- Brief: `plans/ecosystem-docs-engine/briefs/06-generated-references-export.md`
- Shared rules: `plans/ecosystem-docs-engine/briefs/00-shared-rules.md`
- Binding spec: `plans/ecosystem-docs-engine/research/docs-engine-spec.md` (§2 `llms.txt`, §3.1, §3.3 #9, §3.4 #15, §4.1 #5, §4.2 #18, §5.3, §5.4)
- Repository: `/root/projects/876-projects`
- Branch: `feature/ecosystem-docs-engine`
- Date: 2026-11-19

## Outcome

Complete — all four Phase 6 deliverables (API §3.1 reference generators & snapshot contracts, reader continuous reference components with sticky code panel integration, deterministic Markdoc AST Markdown export with visibility/tier/archive enforcement, and per-project `llms.txt` index route) are implemented and verified with unit, component, route, visibility-matrix, archive-exclusion, and snapshot tests. Zero out-of-scope files were modified, and no commits or pushes were made.

## Work performed

1. **Snapshot contracts & API §3.1 reference generators:**
   - Extended strict Zod snapshot schemas in `sdk/src/doc-generator-contracts.ts` with backward-compatible `.optional()` fields needed by spec §3.1 / §3.3 #9 / §3.4 #15 (`thrownBy` on error entries; `title`, `sequencing`, `sideEffects`, `examples` on MCP tools; `description`, `auth`, `dataScope`, `deprecated`, `errors`, `sideEffects`, `examples` on OpenAPI operations; `since`, `async`, `deprecated`, `parameters`, `returns`, `errors`, `examples`, `source` on TypeDoc symbols; `usage`, `env`, `exitCodes`, `examples` on CLI commands; `secret`, `scope` on config properties; `table`, `owner`, `relations`, `indexes`, `constraints`, `dataHandling`, `source`, `example` and field `nullable`/`list`/`default`/`attributes`/`secondary`/`pii`/`secret` on data models). Existing fingerprints and minimal snapshots stay 100% compatible.
   - Created `apps/api/src/modules/docs/docs.reference-generators.ts` providing deterministic §3.1 formula projections and allowlisted Markdoc emitters (`buildOpenApiFormula`, `buildTypeDocFormula`, `buildTypeDocCollectorFormula`, `buildSchemaFormula`, `buildPrismaCollectorFormula`, `buildErrorCatalogFormula`, `buildMcpToolFormula`, `buildCliFormula`, and `buildReferenceFormulaBody` across all 9 `DOC_GENERATOR_NAMES`). Read MCP tool registry shapes from `mcp/src/**` without modifying `mcp/**`.
   - Wired `buildReferenceFormulaBody` into `refreshGeneratedSections` in `apps/api/src/modules/docs/docs.generators.ts`, keeping `generateReference` for fingerprint/version compatibility and skip semantics while storing §3.1 allowlisted Markdoc in `bodyMarkdown`.
   - Added `apps/api/src/modules/docs/__tests__/docs.reference-generators.test.ts` and an end-to-end `refreshGeneratedSections` Markdoc validation test in `apps/api/src/modules/docs/__tests__/docs.generators.test.ts`.

2. **Reader continuous reference components & sticky code panel integration:**
   - Extended `DocsParameterRow` in `src/features/docs/docs-page-view.ts` (`secondary`, `secret`, `pii`, `deprecated`, `constraints`) and enforced `archivedAt != null` and non-internal `visibility` exclusion in `buildDocsPageView` and `isDocsPageHidden`.
   - Created `src/features/docs/components/docs-parameter-list.tsx` (`'use client'`) implementing Stripe-style interactive collapsible nested parameters/attributes (`Show child parameters/attributes`, `Expand all`, `More parameters/attributes`, `<SECRET_VALUE>` masking, `PII`, `Deprecated`, and constraint badges).
   - Created `src/features/docs/components/docs-error-catalog.tsx` (`'use client'`) implementing live search (`Filter error codes`), domain filter buttons, stable `#<code>` anchors, `renamedTo` links, and `Where raised` (`thrownBy`) inside `DocsBuiltDisclosure`.
   - Upgraded `src/features/docs/components/docs-reference.tsx` so OpenAPI (`components.schemas` resource objects + operations with grouped parameters), TypeDoc, Prisma/schema entities, Error catalogue, MCP tool registry (tools + operations), CLI, and config all feed the continuous reference components (`DocsOperationStream` + `DocsScrollSection` + sticky `DocsCodePanel` + collapsible `DocsParameterList` + `DocsErrorCatalog`), forwarded `x-secondary`/`x-secret`/`x-pii` in `schemaToParameterRows`, and extended `docsGeneratedCodeExamples`/`hasGeneratedCodeExamples` across `openapi`, `mcp-tool-registry`, `typedoc`, `schema`, and `cli`.
   - Added `src/features/docs/components/docs-reference-phase6.test.tsx` covering every generator family and sticky `DocsFollowingCodePanel` synchronization.

3. **Deterministic Markdoc AST Markdown export & visibility enforcement:**
   - Rewrote `src/features/docs/docs-markdown.ts` to walk `prepareMarkdocTree(markdown)` deterministically across all 28 allowlisted Markdoc tags, flatten nested `{% attribute %}` trees to indented bullets (grouped by `in` location when multiple locations exist; inline and block `{% enum-value %}` children flattened cleanly), mask secrets as `<SECRET_VALUE>`, enforce `{% visibility %}` (`all` and `agents` included, `humans` stripped, `maintainers` gated on `canMaintain`), strip maintainer-tier fields/sections for readers, exclude archived pages (`lifecycle === 'archived' || archivedAt != null`) and non-internal pages/sections, and export `docsMarkdownHref` + `isDocsPageExportable` + `serializeMarkdocToMarkdown`.
   - Updated `src/features/docs/components/docs-detail.tsx` to pass `{ canMaintain }` to `docsPageMarkdown` and use canonical `docsMarkdownHref(projectId, pageKey)` for `DocsPageActions`.
   - Updated `src/app/api/projects/[projectId]/docs/markdown/[...key]/route.ts` to accept canonical `.md` suffix URLs alongside bare keys, answer `404` for hidden/non-internal/archived pages, resolve `docs.maintain` via `resolveAccessContext` + `canAccess` (failing closed to `false`), and send `content-type: text/markdown; charset=utf-8`, `x-robots-tag: noindex`, and `vary: Accept`.
   - Added `src/features/docs/docs-markdown.test.ts` and expanded `src/app/api/projects/[projectId]/docs/markdown/[...key]/route.test.ts` with the full visibility matrix (`all` / `humans` / `agents` / `maintainers` × anonymous / reader / maintainer) and archived/visibility exclusions.

4. **Per-project `llms.txt` index:**
   - Created `src/features/docs/docs-llms-txt.ts` (`buildDocsLlmsTxt`, `resolvePublicLlmsOrigin`, `DOCS_LLMS_TXT_MAX_BYTES = 30_000`) emitting H1, project description, upfront AI agent directives, deterministic project-set and product-set `- [Title](<canonical .md url>): summary` bullets, deduplicating multi-anchor pages, excluding `archivedAt != null`, stripping loopback/localhost origins (D08), and keeping output cleanly within the `<30 KB` cap.
   - Created `src/app/api/projects/[projectId]/docs/llms.txt/route.ts` enforcing `projects.view`, reading only caller-readable catalog sets in bounded batches (`MENU_BATCH_SIZE = 8`), and returning `text/plain; charset=utf-8` with `x-robots-tag: noindex` and `vary: Accept`.
   - Added `src/features/docs/docs-llms-txt.test.ts` and `src/app/api/projects/[projectId]/docs/llms.txt/route.test.ts` with inline snapshots, order-invariance determinism checks, archived exclusion, size-cap enforcement, and auth/error-propagation checks.

## Changes

### Modified files
- `sdk/src/doc-generator-contracts.ts`
- `apps/api/src/modules/docs/docs.generators.ts`
- `apps/api/src/modules/docs/__tests__/docs.generators.test.ts`
- `src/features/docs/docs-page-view.ts`
- `src/features/docs/components/docs-reference.tsx`
- `src/features/docs/components/docs-detail.tsx`
- `src/features/docs/docs-markdown.ts`
- `src/app/api/projects/[projectId]/docs/markdown/[...key]/route.ts`
- `src/app/api/projects/[projectId]/docs/markdown/[...key]/route.test.ts`

### New files
- `apps/api/src/modules/docs/docs.reference-generators.ts`
- `apps/api/src/modules/docs/__tests__/docs.reference-generators.test.ts`
- `src/features/docs/components/docs-parameter-list.tsx`
- `src/features/docs/components/docs-error-catalog.tsx`
- `src/features/docs/components/docs-reference-phase6.test.tsx`
- `src/features/docs/docs-markdown.test.ts`
- `src/features/docs/docs-llms-txt.ts`
- `src/features/docs/docs-llms-txt.test.ts`
- `src/app/api/projects/[projectId]/docs/llms.txt/route.ts`
- `src/app/api/projects/[projectId]/docs/llms.txt/route.test.ts`
- `plans/ecosystem-docs-engine/reports/06-references-export-neon-report.md`

## Decisions

1. **Backward-compatible optional fields in `sdk/src/doc-generator-contracts.ts`:** All new fields on `z.strictObject` snapshot schemas are `.optional()` so existing minimal snapshots pass strict validation and keep unchanged fingerprints.
2. **Allowlisted Markdoc `bodyMarkdown` on `refreshGeneratedSections`:** Kept `generateReference` for fingerprint/version compatibility while writing §3.1 Markdoc via `buildReferenceFormulaBody`, so stored generated sections validate cleanly with `validateMarkdoc` and serialize cleanly through the Markdoc AST Markdown exporter.
3. **Maintainer permission check in Markdown route without touching `src/lib/auth/**`:** Used the existing `React.cache`-wrapped `resolveAccessContext(auth.userId, auth.orgId)` + `canAccess(..., 'docs.maintain')`, failing closed to `false` when unavailable or when `userId` is omitted.
4. **Canonical `.md` suffix accepted on `[...key]/route.ts`:** Stripping an optional trailing `.md` from the decoded key allows canonical `/api/projects/:id/docs/markdown/<key>.md` URLs (spec §2, §5.4) and existing bare URLs to resolve identically.
5. **Localhost suppression in `llms.txt`:** `resolvePublicLlmsOrigin` suppresses `localhost`, `127.x`, `0.0.0.0`, `::1`, and `*.local` origins and emits path-canonical `/api/projects/<id>/docs/markdown/<key>.md` links instead so local dev hostnames never leak (D08).
6. **Clean extraction of inline `{% enum-value %}` inside `{% attribute %}`:** Markdoc places `{% enum-value %}` inside `<p>` when no blank line precedes it; `serializeAttributeNode` unwraps `EnumValue` children from both direct children and paragraphs so enum values always render as consistent indented Markdown bullets.

## Verification

| Check | Command | Result | Observed |
|---|---|---|---|
| Machine check (start & end) | `fleet-reap; df -h /` | Pass (exit 0) | No stale workers or orphaned MCP servers; `/` at 72% (21G free) |
| API docs test suite | `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts src/modules/docs/__tests__/docs.reference-generators.test.ts src/modules/docs/__tests__/docs.generators.test.ts src/modules/docs/__tests__/docs.collectors.test.ts src/modules/docs/__tests__/docs.reads.test.ts src/modules/docs/__tests__/docs.catalog.test.ts` | Pass (exit 0) | 5 test files passed (5), 109 tests passed (109) |
| SDK docs test suite | `pnpm --filter @876/projects exec vitest run src/doc-generators.test.ts src/types/docs.test.ts src/types/docs-collectors.test.ts` | Pass (exit 0) | 3 test files passed (3), 72 tests passed (72) |
| Web docs & API projects test suite | `pnpm vitest run src/features/docs src/app/api/projects` | Pass (exit 0) | 87 test files passed (87), 512 tests passed (512) |
| App Router docs page tests | `pnpm vitest run "src/app/(app)/projects/[projectId]/docs"` | Pass (exit 0) | 8 test files passed (8), 43 tests passed (43) |
| Post-final-edit touched web suites | `pnpm vitest run src/features/docs/components/docs-reference.test.tsx src/features/docs/components/docs-reference-phase6.test.tsx src/features/docs/docs-markdown.test.ts src/features/docs/docs-llms-txt.test.ts src/app/api/projects/[projectId]/docs` | Pass (exit 0) | 10 test files passed (10), 58 tests passed (58) |
| ESLint on all touched/created files | `pnpm eslint <all 19 modified/created TS/TSX files>` | Pass (exit 0) | 0 errors, 0 warnings |
| Web TypeScript check | `NODE_OPTIONS="--max-old-space-size=4096" pnpm tsc --noEmit -p .` | Pass (exit 0) | `WEB_TSC_OK` (0 errors) |
| SDK TypeScript check (build config) | `NODE_OPTIONS="--max-old-space-size=4096" pnpm --filter @876/projects exec tsc --noEmit -p tsconfig.build.json` | Pass (exit 0) | `SDK_BUILD_TSC_OK` (0 errors in SDK sources) |
| SDK TypeScript check (full incl. tests) | `NODE_OPTIONS="--max-old-space-size=4096" pnpm --filter @876/projects exec tsc --noEmit` | Fail (pre-existing out-of-scope) | 1 pre-existing error in `sdk/src/resources/reviews.test.ts:83`; 0 errors in docs/contracts files |
| API TypeScript check | `NODE_OPTIONS="--max-old-space-size=4096" pnpm --filter @876/projects-api exec tsc --noEmit` | Fail (pre-existing out-of-scope) | 266 pre-existing errors in 58 unrelated files on this branch; 0 errors in `docs.reference-generators.ts`, `docs.generators.ts`, or their tests |
| Next.js production build | `next build` | Not run | Prohibited by Brief 06 rules ("No `next build`") |
| Scope & cleanliness check | `git status --short` | Pass (exit 0) | Only Phase 6 owned files plus pre-existing untouched `plans/mcp-tool-surface/**` and `scripts/agent-tools/fleet-reap.sh` |

## Out-of-scope edits

None. Pre-existing dirty working-tree entries (`plans/mcp-tool-surface/plan.md`, `plans/mcp-tool-surface/briefs/09-deploy-cloud.md`, `plans/mcp-tool-surface/reports/09-deploy-cloud-report.md`, `scripts/agent-tools/fleet-reap.sh`) were left untouched.

## Not done

- `next build` was not run (explicitly forbidden by Brief 06).
- `sdk/src/resources/reviews.test.ts` and pre-existing `apps/api` TypeScript errors outside Phase 6 owned files were not touched.
- 876 Projects MCP tools were not called, and no git commit/push/branch actions were performed per implementer instructions.

## Notes for the orchestrator

- **Canonical `.md` route:** Both `/api/projects/:projectId/docs/markdown/<key>.md` and `/api/projects/:projectId/docs/markdown/<key>` resolve identically; `docsMarkdownHref` emits the canonical `.md` form, and `llms.txt` links exclusively to canonical `.md` URLs.
- **SDK `dist/` rebuild:** Remember to run `pnpm --filter @876/projects build` (or your release build step) before publishing or running any consumer that resolves `@876/projects/contracts` from `dist/` instead of the `projects-source` export condition, so the new optional snapshot fields in `sdk/src/doc-generator-contracts.ts` are present in compiled JS/d.ts.
- **Pre-existing branch TS baseline:** Full `tsc --noEmit` in `sdk` has 1 unrelated error (`sdk/src/resources/reviews.test.ts:83`) and `apps/api` has 266 unrelated errors across 58 files (none in our Phase 6 files); root web `tsc --noEmit -p .` and SDK `tsconfig.build.json` both pass with 0 errors.

## Fix pass 1

Applies F01-F06 from `06-review.md`. No commits, pushes, stashes or process stops. `mcp/**`, `cli/**`, `guidance/**` and the bulk-actions UI were not touched.

### Changes per finding

- **F01.** `src/app/api/projects/[projectId]/docs/llms.txt/route.ts:83` onward collects every menu page key plus the project and product overview keys. It calls `pageByKey` in batches of `MENU_BATCH_SIZE`. It allows a key only when `isDocsPageExportable(detail, unitMetaFromPage(detail.page))` is true. A 404 means not allowed. Other errors propagate. `src/features/docs/docs-llms-txt.ts` has the new required `allowedPageKeys` input and optional `pageInfo`. `collectMenuEntries` and both Overview blocks skip keys that are not allowed. Overview entries use the page's own title and summary when `pageInfo` is given.
- **F02.** `src/features/docs/docs-markdown.ts:70` and `:1148`, `src/features/docs/docs-page-view.ts:182` and `:354` now treat any `visibility !== 'internal'` as not exported. The section filter at `docs-markdown.ts:1156` keeps only `section.visibility === 'internal'`. Several test fixtures omitted `visibility`, so I set `visibility: 'internal'` in the page fixtures of `docs-feature-links`, `docs-reference-article`, `docs-units`, `docs-tiers`, `docs-page-view`, the fragment route test, and the `[...key]` and `products/[productKey]` page tests.
- **F03.** `llms.txt/route.test.ts` has a `pageByKey` mock. A matrix covers anonymous, reader and maintainer against six page states. The states are archived by lifecycle, archived by `archivedAt`, customer visibility, undefined visibility, stub, and other-project 404. Each case asserts the key, title and summary are absent. Further tests cover a non-exportable overview key, a `maintainers`-only block string that is absent for reader and maintainer, and a non-404 error that propagates. `docs-llms-txt.test.ts` passes `allowedPageKeys`.
- **F04.** Both routes now send `cache-control: private, no-store` and `vary: Accept, Cookie, Authorization`. Both route tests assert them.
- **F05.** `markdown/[...key]/route.ts` fetches the exact joined key first. It retries once with `.md` stripped only on a 404. Tests cover the retry order and a real key ending in `.md` (one lookup). A test also covers undefined visibility returning 404.
- **F06.** `src/features/docs/docs-markdown.test.ts` has one test per generator in `DOC_GENERATOR_NAMES`. Each runs `buildReferenceFormulaBody` and `serializeMarkdocToMarkdown` twice, then asserts equal output and no `{% ` token.

### Checks

| Command | Result | Observed |
|---|---|---|
| `fleet-reap; df -h /` | Pass | Nothing reported; disk 72% |
| `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts src/modules/docs/__tests__/{docs.reference-generators,docs.generators,docs.collectors,docs.reads,docs.catalog}.test.ts` | Pass | 5 files, 109 tests |
| `pnpm --filter @876/projects exec vitest run src/doc-generators.test.ts src/types/docs.test.ts src/types/docs-collectors.test.ts` | Pass | 3 files, 72 tests |
| `pnpm vitest run src/features/docs src/app/api/projects` | Pass | 87 files, 544 tests |
| `pnpm vitest run "src/app/(app)/projects/[projectId]/docs"` | Pass | 8 files, 43 tests (after the fixture fix; it failed 10 tests before) |
| Touched web suites (`docs-reference`, `docs-reference-phase6`, `docs-markdown`, `docs-llms-txt`, `src/app/api/projects/[projectId]/docs`) | Pass | 10 files, 90 tests |
| `pnpm eslint <8 touched source and route files>` | Pass | No output, exit 0 |
| `NODE_OPTIONS="--max-old-space-size=4096" pnpm tsc --noEmit -p .` | Pass | exit 0, no errors (run after the last fixture edit) |
| SDK full tsc, API tsc, `next build` | Not run | Unchanged since the original pass; no SDK or API source changed |

Not run: eslint on the fixture-only test edits.
