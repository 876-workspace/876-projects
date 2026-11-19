# Phase 5a Report: Markdoc tag registry and validation in docs.write

## Outcome

Completed Phase 5a (`plans/ecosystem-docs-engine/briefs/05a-markdoc-registry-validation.md`) on `/root/projects/876-projects` (`feature/ecosystem-docs-engine`). Added `@markdoc/markdoc@0.5.13` to `sdk/package.json`, implemented the allowlisted 28-tag Markdoc registry, parser wrapper, validator with one-sentence teaching errors, and AST lint signal extractor under `sdk/src/docs-markdoc/`, exported it from `sdk/src/index.ts`, and wired Markdoc validation (`docs/invalid-markdoc`) plus Markdoc-aware `DW-02`, `DW-08`, and `DW-10` checks into the `docs.write` validation path (`docs.content-contracts.ts` and `docs.units.repository.ts`). All SDK and API docs unit tests pass, and typecheck reports zero errors in all modified and added files.

## Work performed

1. **Dependency (`@markdoc/markdoc`):**
   - Installed `@markdoc/markdoc@0.5.13` into `sdk/package.json` with `pnpm --filter @876/projects add @markdoc/markdoc` (updating `pnpm-lock.yaml` for that dependency only).
2. **Markdoc tag registry & schema (`sdk/src/docs-markdoc/schema.ts`):**
   - Defined all 27 custom tags from `research/docs-engine-spec.md` §4.2 (`endpoint`, `method`, `attribute`, `enum-value`, `returns`, `errors`, `error`, `code-tabs`, `code`, `callout`, `steps`, `step`, `tabs`, `tab`, `entity`, `state-machine`, `state`, `transition`, `side-effects`, `rule`, `source`, `decision`, `sequence`, `sequence-step`, `under-the-hood`, `used-by`, `visibility`) plus Markdoc's built-in `table` tag (28 allowlisted tags total).
   - Built strict Zod attribute schemas (with defaults, required/optional rules, ISO region checks, workspace-relative `source.path`, unique `sequence` actor IDs) and Markdoc `Schema` definitions.
   - Explicitly shadowed Markdoc built-in `if`, `else`, `partial`, `slot` tags and built-in functions (`and`, `or`, `not`, `equals`, `default`, `debug`) to `undefined` in `MARKDOC_CONFIG` so even direct `Markdoc.validate` / `Markdoc.transform` calls cannot execute them (`variables: {}`, `partials: {}`).
   - Enforced `id` as the only global attribute; classified `style`, `class`, and `on*` as forbidden attributes.
3. **Markdoc parser & AST lint signal extraction (`sdk/src/docs-markdoc/parse.ts`):**
   - Wrapped `@markdoc/markdoc`'s `Tokenizer({ html: false })` and `Markdoc.parse(..., { conditionalTags: [], location: true })` (no custom parser).
   - Disabled Markdoc tag processing inside fenced code blocks (`token.children = null` on `fence` tokens) so literal code samples (e.g. Jinja, Liquid, or Markdoc examples) are never evaluated while fence header annotations remain validated.
   - Added `transformMarkdoc` and `extractMarkdocLintSignals` to supply AST-aware `DW-02`, `DW-08`, and `DW-10` signals to `apps/api`.
4. **Markdoc validator & teaching errors (`sdk/src/docs-markdoc/validate.ts`):**
   - Runs AST validation plus `Markdoc.validate(ast, MARKDOC_CONFIG)` and emits deterministic, 1-based line-numbered, one-plain-sentence teaching errors naming the tag, line, problem, and exact fix.
   - Refuses unknown tags, disabled built-in tags (`if`, `else`, `partial`, `slot`), forbidden attributes (`style`, `class`, `on*` on both tags and Markdown annotations), unknown/missing/invalid/duplicate attributes, raw HTML (with exact line tracking inside multi-line paragraphs while permitting code fences, inline code, `{% code %}`, autolinks, `<PLACEHOLDERS>`, math `<`/`>`, and TypeScript generics like `Promise<Customer>`), Markdoc variables/functions, unclosed/unmatched tags, self-closing `{% source %}` with body, disallowed children, orphan child tags outside required parents, `{% attribute %}` nesting beyond depth 8, multiple fences in `{% code %}`, and broken `state-machine`/`sequence` ID references.
   - Handled Markdoc's single-line inline tag wrapping (`paragraph -> inline -> tag[inline]`) so all 18 spec §4.2 examples validate cleanly.
5. **`docs.write` integration (`apps/api/src/modules/docs/docs.content-contracts.ts`, `apps/api/src/modules/docs/docs.units.repository.ts`):**
   - Added `DOCS_INVALID_MARKDOC_CODE` (`'docs/invalid-markdoc'`), `validateDocsUnitMarkdoc`, and `formatMarkdocRefusalMessage`.
   - Updated `writeBatch` to validate Markdoc on every authored section before storage: invalid units are refused with `code: 'docs/invalid-markdoc'`, `httpStatus: 422`, and the full list of per-section teaching errors (recording the refusal on the Execution and escalating on the second refusal), while valid sibling units still publish and valid Markdoc content is stored byte-for-byte unchanged.
   - Updated `DW-02` to inspect parsed Markdoc tag attributes and refuse non-placeholder defaults on `{% attribute secret=true %}` (permitting `<SECRET_VALUE>`).
   - Updated `DW-08` to permit paths/symbols inside `{% source %}`, `{% under-the-hood %}`, `{% code %}`, `{% code-tabs %}`, and Internals/Operations pages (`module`, `symbol`, `architecture`, `decision`, `runbook`, `job`, `config`, `metric`, `analytics-report`, and `endpoint` with `audience: 'internal'`), while refusing (`severity: 'error'`) them inside `{% callout %}` and `{% steps %}` on Guides/Reference pages.
   - Updated `DW-10` to count `{% step %}` tags in quickstarts and recognize `{% code language="..." %}` tags as tagged examples.
6. **Tests:**
   - Added `sdk/src/docs-markdoc/schema.test.ts` and `sdk/src/docs-markdoc/validate.test.ts` covering all 28 tags (valid + invalid cases), all 18 spec §4.2 examples, security refusals, teaching error format invariants, and lint signal extraction.
   - Added `apps/api/src/modules/docs/__tests__/docs.markdoc-validation.test.ts` covering `docs.write` refusal (`docs/invalid-markdoc`), unchanged storage of valid Markdoc, Execution refusal escalation, and Markdoc-aware `DW-02`, `DW-08`, and `DW-10` checks.

## Changes

- `sdk/package.json`: Added `"@markdoc/markdoc": "0.5.13"` to `dependencies`.
- `pnpm-lock.yaml`: Lockfile update for `@markdoc/markdoc@0.5.13` in `sdk`.
- `sdk/src/docs-markdoc/schema.ts` (new): Allowlisted 28-tag registry, Zod attribute schemas, disabled built-in overrides, `MARKDOC_CONFIG`.
- `sdk/src/docs-markdoc/parse.ts` (new): `MARKDOC_TOKENIZER` (`html: false`), `parseMarkdoc`, `transformMarkdoc`, `extractMarkdocLintSignals`.
- `sdk/src/docs-markdoc/validate.ts` (new): `validateMarkdoc` with one-sentence teaching errors and full structural/security/reference checks.
- `sdk/src/docs-markdoc/index.ts` (new): Barrel exports for `docs-markdoc`.
- `sdk/src/docs-markdoc/schema.test.ts` (new): Unit tests for registry completeness, disabled built-ins, defaults, forbidden attribute classification, and `Markdoc.transform`.
- `sdk/src/docs-markdoc/validate.test.ts` (new): Unit tests for plain Markdown, all 18 spec §4.2 examples, all 28 tags (valid + invalid cases), teaching message format, raw HTML, variables/functions, forbidden attributes, syntax errors, and lint signal extraction.
- `sdk/src/index.ts`: Appended `export * from './docs-markdoc/index.js'` (1 line).
- `apps/api/src/modules/docs/docs.content-contracts.ts`: Added `DOCS_INVALID_MARKDOC_CODE`, `validateDocsUnitMarkdoc`, `formatMarkdocRefusalMessage`, and Markdoc-aware `DW-02`, `DW-08`, `DW-10` checks.
- `apps/api/src/modules/docs/docs.units.repository.ts`: Wired Markdoc validation refusal (`docs/invalid-markdoc`, HTTP 422, teaching errors, Execution refusal tracking) into `writeBatch`.
- `apps/api/src/modules/docs/__tests__/docs.markdoc-validation.test.ts` (new): Unit tests for `docs.write` Markdoc refusal, unchanged valid storage, refusal escalation, and `DW-02`/`DW-08`/`DW-10` Markdoc rules.

## Decisions

1. **Export path without editing `sdk/public-exports.json`:** Per the Brief's ownership (`sdk/package.json` dependency line only; `sdk/src/index.ts` append-only; no other existing `sdk` files), exported `docs-markdoc` from `sdk/src/index.ts` (root `@876/projects`) rather than adding a new `./docs-markdoc` subpath entry in `sdk/package.json`/`sdk/public-exports.json`. Verified `sdk/src/boundaries.test.ts` and `sdk/src/publication.test.ts` both pass.
2. **Error shape for `docs/invalid-markdoc` within existing `docsWriteUnitsResultSchema`:** Because `sdk/src/types/docs-units.ts` and `apps/api/src/http/errors.ts` are outside 05a ownership, `writeBatch` pushes `{ unitKey, code: 'docs/invalid-markdoc', message: formatMarkdocRefusalMessage(markdocErrors), httpStatus: 422, ... }` into `result.errors` (which passes `docsWriteUnitsResultSchema.parse(result)` cleanly and preserves every teaching error in `message`, alongside any DW-01..DW-14 `findings` and `escalation`).
3. **Raw HTML detection without corrupting Markdoc parsing:** Kept `Tokenizer({ html: false })` as the sole parser (per spec §4.1 and because `html: true` causes CommonMark `html_block` to swallow closing Markdoc tags like `{% /callout %}`) and scanned non-code AST `text` nodes with accurate inline line tracking to detect raw HTML tags/comments while exempting fenced code, inline code, `{% code %}`, autolinks, `<PLACEHOLDERS>`, math, and TypeScript generics.
4. **No tag evaluation inside fenced code blocks:** Cleared `token.children = null` on `fence` tokens in `parseMarkdoc` so literal `{% ... %}` inside fenced code examples (Jinja, Liquid, Markdoc docs) does not trigger Markdoc parse errors while fence header annotations (e.g. ```` ```ts {% style="..." %} ````) are still checked and refused.
5. **Preserving existing `DW-08` behavior on `business-rule`:** Kept `business-rule` and `workflow` out of the Internals/Operations DW-08 exemption so existing `docs.lint-docs-unit.test.ts` tests continue to enforce DW-08 on `business-rule` reader prose, while exempting `module`, `symbol`, `architecture`, `decision`, `runbook`, `job`, `config`, `metric`, `analytics-report`, and internal `endpoint` (`audience: 'internal'`).

## Verification

| Check | Command | Result | Observed |
|---|---|---|---|
| SDK Markdoc unit tests | `pnpm --filter @876/projects exec vitest run src/docs-markdoc` | pass | 2 test files passed (`schema.test.ts`, `validate.test.ts`), 32 tests passed (0 failed). |
| SDK boundary & publication checks | `pnpm --filter @876/projects exec vitest run src/docs-markdoc src/boundaries.test.ts src/publication.test.ts` | pass | 4 test files passed, 48 tests passed (0 failed). |
| API Markdoc validation tests | `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts src/modules/docs/__tests__/docs.markdoc-validation.test.ts` | pass | 1 test file passed, 9 tests passed (0 failed). |
| Full API docs module test suite | `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts src/modules/docs/__tests__/` | pass | 38 passed, 4 skipped (42 files; 4 DB-gated integration suites skipped without `PROJECTS_DOCS_DB_TESTS=1`); 426 passed, 39 skipped (0 failed). |
| SDK typecheck | `NODE_OPTIONS=--max-old-space-size=6144 pnpm --filter @876/projects typecheck` | pass (0 errors in owned files) | 0 errors in `sdk/src/docs-markdoc/**` and `sdk/src/index.ts`. 1 pre-existing error in untouched `src/resources/reviews.test.ts:83`. |
| API typecheck | `NODE_OPTIONS=--max-old-space-size=6144 pnpm --filter @876/projects-api typecheck` | pass (0 errors in owned files) | 0 errors in `docs.content-contracts.ts`, `docs.units.repository.ts`, and `docs.markdoc-validation.test.ts`. 266 pre-existing errors in 58 untouched files. |
| Machine health check | `fleet-reap` | pass | Exited 0 with no reported stale sessions or orphans. |

## Out-of-scope edits

None. All edits are strictly within the Brief's owned paths (`sdk/package.json` dependency line, `pnpm-lock.yaml`, new `sdk/src/docs-markdoc/**`, 1 appended line in `sdk/src/index.ts`, `apps/api/src/modules/docs/docs.content-contracts.ts`, `apps/api/src/modules/docs/docs.units.repository.ts`, `apps/api/src/modules/docs/__tests__/docs.markdoc-validation.test.ts`, and this report).

## Not done

- Rendering components (`src/features/docs/markdoc/**`), four-layer navigation, and `"Using it / How it's built"` toggle are explicitly Phase 5b and out of scope.
- `sdk/package.json` `./docs-markdoc` subpath export + `sdk/public-exports.json` entry (outside 05a ownership; see Notes).
- 876 Projects MCP calls (`projects_context`, `execution.report`, `projects_session end`) were intentionally skipped per implementer instructions.

## Notes for the orchestrator

1. **Subpath export for Phase 5b:** Spec §4.1 mentions importing from `@876/projects/docs-markdoc`. Because 05a only owned `sdk/package.json`'s dependency line and append-only lines in `sdk/src/index.ts` (and `sdk/src/publication.test.ts` requires any new subpath in `sdk/package.json` to also be classified in `sdk/public-exports.json`), `docs-markdoc` is currently exported from `@876/projects`. When convenient (e.g. before or during Phase 5b), adding `"./docs-markdoc"` to `sdk/package.json` `exports` and `sdk/public-exports.json` `runtimeNeutral` will enable `@876/projects/docs-markdoc` imports as well.
2. **Optional structured `markdocErrors` / `PROJECTS_ERRORS` entry:** `writeBatch` currently returns `code: 'docs/invalid-markdoc'`, `httpStatus: 422`, and the bulleted list of per-section teaching errors in `errors[].message` (all surviving `docsWriteUnitsResultSchema.parse`). If you also want a structured `markdocErrors` array on `docsWriteUnitsResultSchema.errors[]` (`sdk/src/types/docs-units.ts`) or `'docs/invalid-markdoc'` registered in `apps/api/src/http/errors.ts` for `docs.apply.ts` (`POST /docs/patch`), those files can be updated once the parallel worker finishes.
3. **Tree state:** Pre-existing uncommitted files in the tree (including other workers' changes in `delivery`, `plans`, `workflows`, `cli`, `sdk/src/{contracts,index,types,resources/*}.ts`, `plans/mcp-tool-surface/**`, and `scripts/agent-tools/fleet-reap.sh`) were left untouched; nothing was committed or stashed.

## Fix pass 1

Addressed findings F01–F06 from `plans/ecosystem-docs-engine/reports/05a-review.md`.

### Changes by finding

- **F01 (unknown attributes on non-tag node annotations):**
  - `sdk/src/docs-markdoc/validate.ts:1257-1328`: Inspected non-tag node annotations via `node.annotations` (keeping internal Markdoc attributes such as `content`, `language`, `level`, `ordered`, and `marker` distinct from user annotations), running `isForbiddenMarkdocAttribute` first and emitting `{ code: 'unknown-attribute', tag: node.type, line }` with `Line N: attribute "X" on "<node.type>" is not supported; remove "X" (only id is allowed in an annotation).` for any annotation other than `id`, while still scanning remaining `node.attributes` for disallowed expressions and programmatic forbidden attributes.
  - `sdk/src/docs-markdoc/validate.test.ts:1275-1309`: Added tests confirming `Hello {% foo=1 %}`, fenced code with `{% foo=1 %}`, `# H {% data-x="y" %}`, `- item {% foo=1 %}`, and mixed forbidden+unknown annotations are refused in order while `{% #anchor %}` on paragraphs, headings, and fences stays valid.
- **F02 (`@876/projects/docs-markdoc` subpath export):**
  - `sdk/package.json:505-510`: Added `"./docs-markdoc"` subpath export (`projects-source`, `types`, `import`, `default`) matching sibling subpaths.
  - `sdk/public-exports.json:21`: Added `"./docs-markdoc"` to `runtimeNeutral`.
  - `sdk/src/index.ts:923` (removed former line 924): Removed `export * from './docs-markdoc/index.js'` so generic tag constants no longer leak into the root `@876/projects` surface.
  - `apps/api/src/modules/docs/docs.content-contracts.ts:1-6`, `apps/api/src/modules/docs/docs.content-contracts.ts:675-677`: Updated import (and doc comment) from `@876/projects` to `@876/projects/docs-markdoc`.
- **F03 (lockfile isolation):**
  - `pnpm-lock.yaml:553-555`, `pnpm-lock.yaml:1645-1653`, `pnpm-lock.yaml:10044-10048`, `pnpm-lock.yaml:13126-13128`: Restored `pnpm-lock.yaml` from `HEAD` (`git show HEAD:pnpm-lock.yaml > pnpm-lock.yaml`), re-ran `pnpm --filter @876/projects add @markdoc/markdoc@0.5.13`, restored the two unrelated `esbuild@0.27.7` → `0.28.2` lines inside `@vitest/coverage-v8`'s snapshot that pnpm v11.3.0 re-resolved, verified `pnpm install --frozen-lockfile` succeeds with lockfile up to date, and confirmed `git diff pnpm-lock.yaml` touches only `@markdoc/markdoc` entries.
- **F04 (link and image URL scheme validation):**
  - `sdk/src/docs-markdoc/validate.ts:29`, `sdk/src/docs-markdoc/validate.ts:363-436`, `sdk/src/docs-markdoc/validate.ts:1222-1236`, `sdk/src/docs-markdoc/validate.ts:1330-1353`: Added `'forbidden-url'` error code and validated `href`/`src` on AST `link`/`image` nodes as well as markdown-it-downgraded link/image text (outside code contexts) against `/^\s*(?:javascript|data|vbscript):/i` (plus control-char/percent-encoded whitespace obfuscations), emitting `{ code: 'forbidden-url', tag: 'link' | 'image', line }` with `Line N: <link|image> "…" uses a forbidden URL scheme; use an https:, http:, mailto: or relative URL.`
  - `sdk/src/docs-markdoc/validate.test.ts:1320-1406`: Added tests for `javascript:`, `data:` (including AST `image` `data:image/png;base64,...`), `vbscript:`, formatted/obfuscated links, direct AST `link`/`image` nodes, and valid `https:`, `http:`, `mailto:`, relative, anchor, and code-span URLs.
- **F05 (ISO 3166-1 alpha-2 country code set):**
  - `sdk/src/docs-markdoc/schema.ts:97-139`: Replaced the two-letter regex with the explicit 249-code `ISO_3166_1_ALPHA_2_CODES` constant and `ISO_3166_1_ALPHA_2_SET`, refining `isoCountryCode` and `regionCode` (retaining `'all'` for `regionCode`).
  - `sdk/src/docs-markdoc/schema.test.ts:177-213`, `sdk/src/docs-markdoc/validate.test.ts:652-657`, `sdk/src/docs-markdoc/validate.test.ts:938-958`: Added tests verifying `JM` and `all` pass while `XX` and `ZZ` are refused on `callout.region` and `rule.regions`.
- **F06 (narrow DW-08 Internals/Operations exemption to section bodies):**
  - `apps/api/src/modules/docs/docs.content-contracts.ts:1385-1447`: Kept `if (!kind || !MAINTAINER_KINDS.has(kind))` as the outer DW-08 guard so `title`, `summary`, and reader-tier `fields` are always checked on non-maintainer kinds, and applied `if (!isInternalsOrOperationsPage(kind, fields))` only to the `readerSections` body loop.
  - `apps/api/src/modules/docs/__tests__/docs.markdoc-validation.test.ts:415-547`: Added tests verifying `MAINTAINER_KINDS` (`module`, `symbol`, `runbook`) remain exempt everywhere, while all 7 newly exempted Internals/Operations kinds (`architecture`, `decision`, `job`, `config`, `metric`, `analytics-report`, internal `endpoint`) pass paths in section bodies and refuse paths in `title` and `summary` with `DW-08` (`severity: 'error'`).

### Verification (Fix pass 1)

| Check | Command | Result | Observed |
|---|---|---|---|
| Frozen lockfile check | `pnpm install --frozen-lockfile && git diff pnpm-lock.yaml` | pass | Exited 0 ("Lockfile is up to date, resolution step is skipped"); `git diff pnpm-lock.yaml` touches only `@markdoc/markdoc` (importer, package, and snapshot entries). |
| SDK Markdoc unit tests | `pnpm --filter @876/projects exec vitest run src/docs-markdoc` | pass | 2 test files passed (`schema.test.ts`, `validate.test.ts`), 34 tests passed (0 failed). |
| SDK boundary & publication checks | `pnpm --filter @876/projects exec vitest run src/docs-markdoc src/boundaries.test.ts src/publication.test.ts` | pass | 4 test files passed, 50 tests passed (0 failed). |
| API Markdoc validation tests | `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts src/modules/docs/__tests__/docs.markdoc-validation.test.ts` | pass | 1 test file passed, 9 tests passed (0 failed). |
| API Markdoc + lint unit tests | `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts src/modules/docs/__tests__/docs.markdoc-validation.test.ts src/modules/docs/__tests__/docs.lint-docs-unit.test.ts` | pass | 2 test files passed, 52 tests passed (0 failed). |
| Full API docs module test suite | `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts src/modules/docs/__tests__/` | pass | 38 passed, 4 skipped (42 files; 4 DB-gated suites skipped without `PROJECTS_DOCS_DB_TESTS=1`); 426 passed, 39 skipped (0 failed). |
| SDK typecheck | `NODE_OPTIONS=--max-old-space-size=6144 pnpm --filter @876/projects typecheck` | pass (0 errors in owned files) | 0 errors in `sdk/src/docs-markdoc/**` and `sdk/src/index.ts`. 1 pre-existing error in untouched `src/resources/reviews.test.ts:83`. |
| API typecheck | `NODE_OPTIONS=--max-old-space-size=6144 pnpm --filter @876/projects-api typecheck` | pass (0 errors in owned files) | 0 errors in `docs.content-contracts.ts`, `docs.units.repository.ts`, and `docs.markdoc-validation.test.ts`. 266 pre-existing errors in 58 untouched files. |
| Machine health check | `fleet-reap` | pass | Exited 0 with no reported stale sessions or orphans. |
