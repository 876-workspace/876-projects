# Phase 6 review

**Verdict: fix needed.** F01 and F02 are the blocking findings. The Markdown route's maintainer gating is correct. The llms.txt visibility enforcement is not verified, and the tests do not cover it.

Checked:
- `mcp/**` and `cli/**` are not edited.
- The vitest run passes: 8 files, 36 tests, covering `docs-markdown`, `docs-llms-txt` and `src/app/api/projects/[projectId]/docs`.
- Both new and changed routes call `requireApiAccess(projects.view)`.
- The Markdown route resolves `docs.maintain` through `resolveAccessContext` and fails closed.
- `shouldIncludeVisibility` drops `humans` and unknown values, and gates `maintainers` on `canMaintain`.

Not reviewed in depth: the generator formulas in `docs.reference-generators.ts` and the reader components. I only confirmed that their tests pass. Do not count this review as acceptance of the generators.

## F01 (high): llms.txt does no per-page export gating, and the synthetic Overview entries are never validated
- File: `src/app/api/projects/[projectId]/docs/llms.txt/route.ts:59-79`, `src/features/docs/docs-llms-txt.ts:100-124, 187-204, 238-253`.
- Wrong: the Markdown route 404s a page when `isDocsPageExportable` is false: stub, unpublished, `visibility !== 'internal'`, empty view or archived. llms.txt only filters `item.archivedAt != null`, and `DocsSetMenu` items carry no visibility, status or published flag.
  - Any such page that appears in a menu has its title and summary listed in llms.txt, and its link 404s.
  - `catalog.projectOverviewPageKey` and `product.overviewPageKey` are emitted unconditionally, with the project or product name and summary, without checking that the page exists, is published or is exportable.
  - The brief requires "only pages the caller may read". That is not enforced here. It relies on the menu API, which no test checks.
- Fix: in the route, after building the menus, collect the unique page keys. This includes the overview keys. For each key call `projects.docs.pageByKey(auth.orgId, projectId, key, { signal })`, in batches of `MENU_BATCH_SIZE`. Build the allowed key set from the pages for which `isDocsPageExportable(detail, unitMetaFromPage(detail.page))` is true. Treat a 404 result as not allowed and propagate other errors. Pass `allowedPageKeys: ReadonlySet<string>` to `buildDocsLlmsTxt`, add that field to `DocsLlmsTxtInput`, and skip every entry whose `pageKey` is not in it. This applies to `collectMenuEntries` and to both overview blocks. Use the page's own `title` and `summary` for the overview entries.

## F02 (medium): the visibility check fails open when `visibility` is undefined
- File: `src/features/docs/docs-markdown.ts:68-71, 1161-1168`, and `src/features/docs/docs-page-view.ts:179-183, 352-356`.
- Wrong: `detail.page.visibility !== undefined && detail.page.visibility !== 'internal'` treats a missing value as exportable. `docsVisibilitySchema` is a required enum, so a missing value indicates a malformed payload. Section filtering has the same defect (`section.visibility === undefined || ...` in `docsPageMarkdown`).
- Fix: replace each check with `detail.page.visibility !== 'internal'`, and in the section filter with `section.visibility === 'internal'`. Update the test fixtures in `docs-markdown.test.ts` and `markdown/[...key]/route.test.ts` so every `detail()` helper sets `visibility: 'internal'` explicitly.

## F03 (medium): the llms.txt visibility matrix is not tested
- File: `src/app/api/projects/[projectId]/docs/llms.txt/route.test.ts:152-230`, `src/features/docs/docs-llms-txt.test.ts`.
- Wrong: the tests only check auth 401/403 (a mocked access response), archived exclusion, and the localhost origin. There is no test that:
  - a page the export refuses (customer visibility, stub, unpublished) is absent from llms.txt;
  - a `for="maintainers"` page or section is absent;
  - another project's page keys are absent;
  - the overview keys are validated.
- Fix: after F01, add route tests whose `pageByKey` mock returns, per key:
  - a customer-visibility page,
  - a stub,
  - an unpublished page,
  - an archived page,
  - a 404 result.
  Assert that none of these keys, titles or summaries appear in the response text. Add a test asserting that llms.txt output never contains a string that appears only inside `{% visibility for="maintainers" %}` prose.

## F04 (medium): the route has no private cache header, but its output varies by caller permission
- File: `src/app/api/projects/[projectId]/docs/markdown/[...key]/route.ts:55-61` and `llms.txt/route.ts:84-90`.
- Wrong: the response differs by `docs.maintain` and carries only `vary: Accept`. A shared cache could serve maintainer-only text to a reader.
- Fix: add `'cache-control': 'private, no-store'` to both responses, and `vary: 'Accept, Cookie, Authorization'`. Assert both headers in the tests.

## F05 (low): the `.md` suffix is stripped unconditionally
- File: `markdown/[...key]/route.ts:13-16`, `docs-markdown.ts` (`docsMarkdownHref`).
- Wrong: a real page key that ends in `.md` becomes unreachable, and its link collides with another key.
- Fix: in `normalizeMarkdownPageKey`, try the exact joined key first. Strip `.md` only after `pageByKey` returns not-found for the exact key, then retry once.

## F06 (low): the generators are verified by the report only
- Wrong: the report says the generators emit the §3.1 fields and the reader renders them. I did not verify it, and the llms.txt/export tests above do not exercise generator output.
- Fix: add one test that feeds `buildReferenceFormulaBody` output for each of the 9 `DOC_GENERATOR_NAMES` through `serializeMarkdocToMarkdown` twice, with equal output both times (determinism). The test should also assert that no `{% ` token survives in the output.
