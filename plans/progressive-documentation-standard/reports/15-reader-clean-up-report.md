---
brief: 15-reader-clean-up
status: complete
result: The Docs reader shows documentation only, and the readiness table now lives in Maintain as Coverage.
worker:
  harness: claude
  account: claude2
  model: claude-sonnet-5-5
  effort: medium
started: 2026-11-14T17:00:00Z
ended: 2026-11-14T17:35:00Z
attempt: 1
---

# Phase 1 report: Reader clean-up (Phase 15)

## Outcome

complete. Each field of each template now has a `section`, and `DOCS_KIND_LABELS` exists in the new `@876/projects/docs-vocabulary`. The reader renders one block per template section (fields, then non-placeholder, non-repeating prose), with no "Structured fields" heading, no status pill, no audience line, no stub notice and no placeholder pages. Sources, publication label, review state, traces, the Why panel and the revisions link sit in one collapsed `About this page` block; the footer is `Updated {date}`. Each page has Copy as Markdown and View as Markdown, and archived pages show a tombstone. Stubs, unpublished pages and empty pages are hidden from the menu, search, previous/next and direct URLs. The menu has an `Other pages` group instead of path groups, the reader home has no readiness table or fallback heading, and Maintain's Coverage section starts with the reworked readiness table.

## Changes

| Path | Change |
| ---- | ------ |
| sdk/src/docs-templates.ts | `DocsTemplateField.section`; `FIELD_SECTIONS` map; `fieldSection()`; `template()` renamed and exported as `defineDocsTemplate` (throws when a field has no home) |
| sdk/src/docs-templates.test.ts | every field has a section of its template; throw test; mapped-field spot checks |
| sdk/src/docs-vocabulary.ts, docs-vocabulary.test.ts | new, only `DOCS_KIND_LABELS` |
| sdk/package.json, sdk/public-exports.json | `./docs-vocabulary` subpath export, like `./docs-readiness` |
| src/features/docs/docs-page-view.ts | new pure view: blocks, extras, placeholder and repeat rules, TOC entries, `isDocsPageHidden` |
| src/features/docs/docs-markdown.ts | new pure `docsPageMarkdown` |
| src/features/docs/docs-unit-data.ts | `loadHiddenDocsPageIds` (cached per request) |
| src/features/docs/docs-units.ts (+test) | `groupUnitPagesForNav` falls back to one `Other pages` group; `containerFromUnitKey` removed |
| src/features/docs/components/docs-data.tsx | new `DocsDetail` (blocks, actions, tombstone, `Updated` footer), `DocsToc` from view, home without fallback heading/cards, hidden filter in nav, home, search, prev/next |
| src/features/docs/components/docs-fields.tsx | `only` prop |
| src/features/docs/components/docs-about-page.tsx | new collapsed `About this page` block |
| src/features/docs/components/docs-page-actions.tsx | new client component: Copy as Markdown / View as Markdown |
| src/features/docs/components/docs-mobile.tsx (+test) | section list built from the same view; takes `unit` |
| src/app/(app)/projects/[projectId]/docs/[...key]/page.tsx | hidden-page empty state, About block, panels moved into it |
| src/app/(app)/projects/[projectId]/docs/page.tsx | readiness table removed from reader home |
| src/app/(app)/projects/[projectId]/docs/maintain/page.tsx | Coverage shows the readiness table first |
| src/app/api/projects/[projectId]/docs/markdown/[...key]/route.ts (+test) | `text/markdown` route, 404 for hidden pages |
| src/features/projects/docs/project-docs-readiness.tsx (+test) | columns Page, Kind, State, Changed by, Updated; no caption or description; no entity in `buildDocTraceItems` |
| src/features/docs/components/docs-reader.test.tsx | new reader tests |
| src/features/docs/components/docs-data.test.tsx, docs-units.test.tsx | updated for the removed home cards and status pills |

## How it works now

Start with `src/features/docs/docs-page-view.ts#buildDocsPageView`. It reads the stored `fields` section, finds the page kind (`unit.kind`, else inferred), and walks `DOCS_TEMPLATES[kind].sections`. For each section it collects the non-empty fields whose `section` matches and the prose section with the same title. It drops the prose if it is a placeholder (blank, `{}`, or starting `See ` under 12 words) or a repeat of a field (normalized text equal to or inside a field's text). A block with nothing left is dropped. Sections the template does not name follow, minus placeholders. `DocsDetail`, `DocsToc`, `DocsMobileSections` and `docsPageMarkdown` all use this view, so they cannot disagree.
`isDocsPageHidden` marks stubs, archived pages, pages without a published revision and pages with an empty view. `loadHiddenDocsPageIds` applies it by opening every non-stub unit page (8 at a time), because the nav list does not carry content. `DocsNavData`, `DocsHomeData`, `DocsSearchResults` and `DocsPrevNext` filter with it, and `[...key]/page.tsx` shows the empty state with a link to Docs.

## Contracts added or changed

- `DocsTemplateField.section: string`; `defineDocsTemplate` exported from `@876/projects/docs-templates` (was private `template`).
- New `@876/projects/docs-vocabulary` exporting `DOCS_KIND_LABELS: Record<DocsUnitKind, string>` (the 23 kinds that exist now).
- New route `GET /api/projects/{projectId}/docs/markdown/{...key}` (module `projects`, permission `projects.view`).
- `DocsToc` and `DocsMobileSections` take a required `unit: DocsUnitMeta | null`. `DocsFields` takes `only`.
- `buildDocTraceItems` no longer returns the `context` (entity) item.

## Decisions taken and deviations

- The nav list has no `publishedRevisionId` or sections, so "no published revision" and "renders nothing" are decided from page detail, and only for documentation units; hand-written pages stay in the menu (parents of the tree). A hand-written page with no sections is hidden only when opened directly and it has no summary.
- Stored fields with no template field (unknown names) are not shown, because the brief gives them no block. The endpoint legacy `scopes` is still shown as `permissions`.
- "Sources" in About is `DocsSources` (rendered only for readers who can maintain, so ordinary readers do not see its error notice). The Why panel keeps its existing error notice inside the block. The trace links ("Traces to") also moved into About; the brief did not list them, but leaving them in the reading flow contradicts "documentation only".
- Markdown skips generated (non-Markdown) sections.
- The `Updated` date is the latest of the page `updatedAt` and section `verifiedAt`, formatted with `formatDate`.
- The tombstone date is the page `updatedAt` (the API returns no archive date). Any archived page opened by key shows it, since pages carry no alias data in the detail read.
- The Coverage table rows with no page link to the Docs base (the old fallback `${base}/docs` was wrong).
- The "Coverage" tab filter nav still has the aria-label "Documentation readiness filter".

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects exec vitest run src/docs-templates.test.ts` | 54 passed | observed |
| `pnpm --filter @876/projects exec vitest run src/docs-vocabulary.test.ts src/boundaries.test.ts src/publication.test.ts` | passed | observed |
| `pnpm exec vitest run src/features/docs src/features/projects/docs` | 17 files, 90 tests passed | observed |
| `pnpm exec vitest run "src/app/api/projects/[projectId]/docs"` (with the above) | 20 files, 96 tests passed | observed |
| `pnpm exec eslint src/features/docs src/features/projects/docs "src/app/(app)/projects/[projectId]/docs" "src/app/api/projects/[projectId]/docs"` | no output | observed |
| Web, API and SDK type-checks | | not run (host OOM); changes re-read for null versus undefined |

## Out-of-scope edits

- sdk/src/docs-vocabulary.ts, sdk/package.json, sdk/public-exports.json: the brief's step 2 and the parent instructions.
- src/app/api/projects/[projectId]/docs/markdown/: the route named in scopePaths.

## Not done

- Phase 16b replaces `Kind` with `Product` and `Doc set`; the trust line is Phase 8b.
- `docs-shell.test.tsx` already fails `prettier --check`; left untouched.

## Notes for the orchestrator

- `loadHiddenDocsPageIds` costs one page read per documentation unit per request (cached per request, batches of 8). If that is too slow, the API's page list should carry `publishedRevisionId` and a "has content" flag, which is outside this brief.
- Authorization of the Markdown route matches the reader page (`projects.view`); no extra access is added.

## Fix pass 1

The coordinator asked for real tests of the tombstone and the `About this page` block against the actual page route. I added `src/app/(app)/projects/[projectId]/docs/[...key]/page.test.tsx`. It renders the real `DocsPageDetailPage` with the real `DocsDetail`, `DocsAboutPage`, `DocsToc`, `DocsShell` and `docsPublicationLabel`. Only the async server components that read other services are replaced by marker text (`DocsWhyData`, `DocsSources`, `DocsPageProvenanceData`, and the nav, previous/next and entity relations in `docs-data`), plus the project breadcrumb and tabs. No source file changed.

Tests added:
- Sources, publication label (`Completed Run · Not committed`), review state (`Orientation — unreviewed`), traces and the Why panel appear inside the collapsed `About this page` block, each once. The article and the breadcrumb contain none of them. The footer text is exactly `Updated {date}`.
- Readers without `docs.maintain` get the About block without the sources panel; the Why panel stays.
- An archived page renders its title, `This page was archived on {date}.` and a link to `/projects/prj_1/docs`. None of its sections, the About block, the panels or `Copy as Markdown` render.

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects exec vitest run src/docs-templates.test.ts` | 1 file, 54 tests passed | observed |
| `pnpm exec vitest run src/features/docs src/features/projects/docs "src/app/(app)/projects/[projectId]/docs" "src/app/api/projects/[projectId]/docs"` | 22 files, 104 tests passed (includes the new page test and the Markdown route test) | observed |
| `pnpm exec eslint src/features/docs src/features/projects/docs "src/app/(app)/projects/[projectId]/docs" "src/app/api/projects/[projectId]/docs"` | no output, exit 0 | observed |
| `pnpm exec prettier --check` on the new test file | passed | observed |
| Web, API and SDK type-checks | | not run (host OOM) |


## Orchestrator review (attempt 1)

One fix pass (missing route-level tests for tombstone and About block), then no findings. Re-run by the orchestrator (observed): web docs tests 22 files / 104 passed, SDK docs-templates 54 passed, eslint clean, `git diff --check` clean. Not run: web/API/SDK type-checks (host OOM). Known follow-up: hidden-page detection reads each unit page per request (`loadHiddenDocsPageIds`); Phase 16a's catalog read replaces it.
