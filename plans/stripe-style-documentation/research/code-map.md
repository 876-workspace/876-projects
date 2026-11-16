# PROJ-238: Stripe-style documentation — Code map

- **Plan / Issue:** 876 Projects Issue **PROJ-238** (`plans/stripe-style-documentation/plan.md`)
- **Scope:** Current `main` checkout read as-is (read-only research; no code edits, git commands, installs, builds, or test runs performed).
- **Sources merged:** Board research reports `#6` (`p4-p5`, Q14–Q17), `#7` (`p3`, Q8–Q13), `#8` (`p1-p2`, Q1–Q7), and `#9` (`p6-p9`, Q18–Q22).

## Summary: Phases to Questions

| Phase | Area | Questions | Primary ownership surface |
| ----- | ---- | --------- | ------------------------- |
| **P1** | Reader shell | Q1–Q4 | `src/app/(app)/docs/**`, `src/app/(app)/projects/[projectId]/docs/**`, `DocsShell`, `DocsSetView`, `DocsHubData`, `DocsProjectBlock` |
| **P2** | Reader vs maintainer content | Q5–Q7 | `DocsTrustLine`, `DocsData`, `DocsFeatureLinks`, `DocsFields`, `DocsAboutPage`, `DocsSources`, `docs-units.ts`, `docs-markdown.ts` |
| **P3** | Reference navigation | Q8–Q13 | `apps/api/src/modules/docs/docs.catalog.ts`, `sdk/src/types/docs-catalog.ts`, `docs-set-menu.tsx`, `integration.json`, MCP/error registries, `docsSetForPage` |
| **P4** | Reference article & code panel | Q14 | `docs-reference.tsx`, `docs-code-panel.tsx`, `docs-fields.tsx`, `docs-page-view.ts`, `docs-section-body.tsx`, `Markdown` / `rehype-highlight` |
| **P5** | Templates & page kinds | Q15–Q17 | `sdk/src/docs-templates.ts`, `sdk/src/docs-archetypes.ts`, `sdk/src/types/docs-units.ts`, `docs.apply.ts` |
| **P6** | Write-time checks | Q18 | `apps/api/src/modules/docs/docs.content-contracts.ts`, `docs.unit-publication.repository.ts`, `docs.units.repository.ts`, `mcp/src/docs-unit-tools.ts` |
| **P7** | Requirement detection | Q19 | `sdk/src/docs-requirements.ts`, `sdk/src/docs-rules.ts`, `apps/api/src/modules/docs/docs.requirements.ts`, `docs.gaps.ts` |
| **P8** | Guidance | Q20 | `sdk/src/guidance/seed.ts`, `agent-instructions.ts`, `contracts.ts`, `apps/api/src/modules/guidance/guidance.service.ts` |
| **P9** | PROJ adoption prerequisites (PD Brief 17) | Q21 | `docs.apply.ts`, `software.seed.ts`, `apps/api/openapi/integration.json`, `mcp/src/docs-collectors.ts`, `sdk/src/software-detection.ts` |
| **Tests** | Repo test files & commands | Q22 | Web (`src/`, `tests/`), `apps/api`, `sdk`, `mcp`, `cli` & collectors |

---

## P1 — Reader shell

## 1. Routes, layouts, and rendered shell components

**Files & lines:**
- `src/app/layout.tsx` (`RootLayout`)
- `src/app/(app)/layout.tsx:144-156` (`AppLayout`, wraps `{children}` in `<Shell>`)
- `src/app/(app)/docs/page.tsx:16-31`
- `src/app/(app)/projects/[projectId]/docs/page.tsx:44-98`
- `src/app/(app)/projects/[projectId]/docs/sets/[setKey]/page.tsx:52,66,73-83`
- `src/app/(app)/projects/[projectId]/docs/products/[productKey]/page.tsx:86-160`
- `src/app/(app)/projects/[projectId]/docs/products/[productKey]/[setKey]/page.tsx:64,78,85-95`
- `src/app/(app)/projects/[projectId]/docs/[...key]/page.tsx:125-238`
- `src/features/docs/components/docs-set-view.tsx:40-63`

**Current behaviour:**
Only two layout files wrap these routes (`src/app/layout.tsx` and `src/app/(app)/layout.tsx:144-156`, which renders `<Shell>`): there is no `projects/layout.tsx`, `[projectId]/layout.tsx`, or `docs/layout.tsx`, so every project Docs page renders `ProjectBreadcrumb` and `ProjectTabs` directly in its own page component. None of the reader routes render `ProjectBreadcrumb` or `ProjectTabs` from a nested layout.

| Route | Route file | Rendered frame & docs shell components |
| ----- | ---------- | -------------------------------------- |
| `/docs` (Docs org hub) | `src/app/(app)/docs/page.tsx:16-31` | `<h1>Docs</h1>`, `<SystemMapData>`, `<DocsHubData>`. Renders **none** of `ProjectBreadcrumb`, `ProjectTabs`, `DocsBreadcrumb`, `DocsProductTabs`, `DocsShell`, `DocsSetView`. |
| `/projects/[projectId]/docs` (Project docs home) | `src/app/(app)/projects/[projectId]/docs/page.tsx:44-98` | `ProjectBreadcrumb` (`47, 74`), `ProjectTabs` (`48, 75`), `DocsModeToggle` (`49-53`, normal view only), `DocsSearchForm` (`58, 80`), and `DocsHomeData` (`61-66`) or `DocsSearchResults` (`88-93`). Renders **none** of `DocsBreadcrumb`, `DocsProductTabs`, `DocsShell`, `DocsSetView`. |
| `/projects/[projectId]/docs/sets/[setKey]` (Project set view) | `src/app/(app)/projects/[projectId]/docs/sets/[setKey]/page.tsx:73-83` | `ProjectBreadcrumb` (`75`), `ProjectTabs` (`76`), `DocsSetView` (`77-81`). Inside `DocsSetView` (`docs-set-view.tsx:40-63`): `DocsBreadcrumb`, `DocsSearchForm`, `DocsProductTabs`, and `DocsShell` with `DocsSetMenuNav`. Error fallbacks at `52, 66` render `ProjectTabs` only. |
| `/projects/[projectId]/docs/products/[productKey]` (Product overview) | `src/app/(app)/projects/[projectId]/docs/products/[productKey]/page.tsx:86-160` | `ProjectBreadcrumb` (`88`), `ProjectTabs` (`89`), `DocsBreadcrumb` (`91-99`), `DocsSearchForm` (`100`), `DocsProductTabs` (`112`, `activeKey="overview"`), and `DocsShell` (`113-159`) directly (with `DocsSetMenuNav` or fallback `<p>{product.name}</p>`, `DocsToc`, and either `DocsDetail` or a `"Doc sets"` list with `pageCount`). Does **not** render `DocsSetView` (nor `aside`, `DocsAboutPage`, or `DocsPrevNext`). |
| `/projects/[projectId]/docs/products/[productKey]/[setKey]` (Product set view) | `src/app/(app)/projects/[projectId]/docs/products/[productKey]/[setKey]/page.tsx:85-95` | `ProjectBreadcrumb` (`87`), `ProjectTabs` (`88`), `DocsSetView` (`89-93`). Error fallbacks at `64, 78` render `ProjectTabs` only. |
| `/projects/[projectId]/docs/[...key]` (Page detail) | `src/app/(app)/projects/[projectId]/docs/[...key]/page.tsx:125-238` | `ProjectBreadcrumb` (`127`), `ProjectTabs` (`128`), `DocsBreadcrumb` (`130`), `DocsSearchForm` (`131`), `DocsProductTabs` (`133-138`, only when `placement && catalogData`), and `DocsShell` (`139-236` with `DocsSetMenuNav` or `<span />`, `DocsToc`, optional `DocsPageAside`, `DocsDetail` or `ProjectsEmptyState`, `DocsEntityRelations`, `DocsAboutPage`, `DocsPrevNext`). Does **not** render `DocsSetView`. |

**Covering tests:**
- `src/app/(app)/docs/page.test.tsx`
- `src/app/(app)/projects/[projectId]/docs/sets/[setKey]/page.test.tsx`
- `src/app/(app)/projects/[projectId]/docs/products/[productKey]/page.test.tsx`
- `src/app/(app)/projects/[projectId]/docs/products/[productKey]/[setKey]/page.test.tsx`
- `src/app/(app)/projects/[projectId]/docs/[...key]/page.test.tsx`

**Notes / surprises / unconfirmed:**
- **Gap:** No `page.test.tsx` exists for `src/app/(app)/projects/[projectId]/docs/page.tsx`.
- On `/projects/[projectId]/docs`, `DocsModeToggle` (`49-53`) is omitted when rendering the `?q=` search results branch (`72-98`).

---

## 2. Set view title and description, and product summary field

**Files & lines:**
- `src/features/docs/components/docs-set-view.tsx:30-39,54-61`
- `src/app/(app)/projects/[projectId]/docs/products/[productKey]/page.tsx:106`
- `apps/api/src/modules/docs/docs.reads.ts:295-319` (`readCatalog`)
- `apps/api/src/modules/docs/docs.catalog.repository.ts:19-36` (`listCatalogEntities`)
- `apps/api/src/modules/docs/docs.catalog.ts:311-328` (`buildCatalog`)
- `sdk/src/types/docs-catalog.ts:29` (`summary: z.string().nullable()`)
- `sdk/src/types/software.ts:247` (`summary: z.string().trim().max(600).nullable().optional()`)
- `apps/api/src/modules/software/software.service.ts:482,515` (`upsertEntity`)
- `src/app/api/projects/[projectId]/software/[entityRef]/route.ts:59,103`
- `apps/api/src/modules/software/software.seed.ts:198,264`
- `apps/api/src/modules/docs/docs.init.ts:104-114,151`

**Current behaviour:**
In `src/features/docs/components/docs-set-view.tsx:30-39, 54-61`, `owner` is `menu.product?.name ?? catalog.project.name` and `summary` is `product?.summary ?? catalog.project.description`. On the server, `readCatalog` (`apps/api/src/modules/docs/docs.reads.ts:295-319`) maps `project.description ?? null` from the Project record (`308-313`) and reads non-archived `softwareEntity` rows with `summary: true` (`apps/api/src/modules/docs/docs.catalog.repository.ts:19-36`); `buildCatalog` (`apps/api/src/modules/docs/docs.catalog.ts:311-328`) exposes `entity.summary` directly as `products[i].summary` (`sdk/src/types/docs-catalog.ts:29`). Thus a product **does** have a summary field (`SoftwareEntity.summary`, `z.string().trim().max(600).nullable().optional()` at `sdk/src/types/software.ts:247`), which is written by:
- `software.service.ts` `upsertEntity` (`482, 515`), also preserved/updated via `src/app/api/projects/[projectId]/software/[entityRef]/route.ts:59, 103`;
- `software.seed.ts`: sets `null` on the anchor `application` (`198`), but writes placeholder text `` `Structural seed of the ${root.rootKind} root ${locator}.` `` on child roots (`264`);
- `docs.init.ts:104-114, 151`: omits `summary` on container products (`null` on create); only `area` child entities receive `summary: item.description`.

**Covering tests:**
- `apps/api/src/modules/docs/__tests__/docs.catalog.test.ts`
- `apps/api/src/modules/docs/__tests__/docs.reads.test.ts`
- `src/features/docs/components/docs-catalog-ui.test.tsx`

**Notes / surprises / unconfirmed:**
- **Contradiction / surprise:** In `docs-set-view.tsx:39`, `product?.summary ?? catalog.project.description` falls back to the **Project's** description under a **Product's** heading whenever `product.summary` is `null` or `product` is missing (whereas `products/[productKey]/page.tsx:106` checks `product.summary` alone and omits it when `null`).
- **Boilerplate seed text:** `apps/api/src/modules/software/software.seed.ts:264` seeds child product roots with non-null boilerplate text (`` `Structural seed of the ${root.rootKind} root ${locator}.` ``).
- **Test gap:** `docs-catalog-ui.test.tsx:273, 283` passes `summary: null` in fixtures and does not test `product.summary` or the `catalog.project.description` fallback.

---

## 3. `DocsShell` grid, sticky behaviour, right aside, and left menu scrolling

**Files & lines:**
- `src/features/docs/components/docs-shell.tsx:20-56`
- `src/features/docs/components/docs-set-menu.tsx:10-11,40-71`
- `src/features/docs/components/docs-data.tsx:350-361` (mobile `xl:hidden` inline `DocsCodePanel`)

**Current behaviour:**
`DocsShell` (`src/features/docs/components/docs-shell.tsx:20-56`) uses a responsive CSS Grid whose columns depend on `rightColumn = aside ?? toc` (`20`): base `grid min-w-0 grid-cols-1 gap-8 pb-[calc(env(safe-area-inset-bottom)+4rem)]`, expanding at `lg:` to `lg:grid-cols-[248px_minmax(0,1fr)]`, and at `xl:` when `rightColumn` exists to `xl:grid-cols-[248px_minmax(0,1fr)_minmax(280px,360px)]` if `aside` is passed (`26`) or `xl:grid-cols-[248px_minmax(0,1fr)_208px]` if only `toc` is passed (`27`). The center column uses `max-w-[76ch] min-w-0` when `rightColumn` exists, else `w-full min-w-0` (`46`). The right column (`49-55`, `hidden min-w-0 xl:block`) wraps `rightColumn` in `sticky top-4 max-h-[calc(100svh-2rem)] overflow-y-auto` (`51`), so pages with code examples (`DocsPageAside`) completely replace `DocsToc` in the desktop right rail; below `xl`, the desktop right rail is hidden and code-panel pages fall back to an inline `xl:hidden` `DocsCodePanel` (`docs-data.tsx:350-361`). The left rail wrapper (`docs-shell.tsx:31`) applies `min-w-0 lg:sticky lg:top-4 lg:max-h-[calc(100svh-2rem)] lg:self-start lg:overflow-y-auto` (collapsing to `<details open={false}>Pages</details>` below `lg`, `32-44`), and a horizontal scrollbar appears inside it because `lg:overflow-y-auto` is set **without** `lg:overflow-x-hidden` (per the CSS Overflow spec, setting `overflow-y: auto` coerces computed `overflow-x` from `visible` to `auto`), while `DocsSetMenuNav` (`docs-set-menu.tsx:10-11, 40-71`) renders `<span className="min-w-0">{item.title}</span>` (`70`) without `truncate`, `break-words`, or `overflow-wrap: anywhere` (nor on `group.title` at `40`), plus nested `paddingLeft: ${0.5 + item.depth * 0.75}rem` (`56`) and `shrink-0` `item.method` badges (`66`) inside the fixed `248px` track.

**Covering tests:**
- `src/features/docs/components/docs-shell.test.tsx`
- `src/features/docs/components/docs-units.test.tsx:213-224,456-480,566` (`aside` preference & mobile `xl:hidden` placement)
- `src/features/docs/components/docs-catalog-ui.test.tsx:150-194` (`DocsSetMenuNav`)

**Notes / surprises / unconfirmed:**
- Because `rightColumn = aside ?? toc` (`docs-shell.tsx:20`), pages with a code panel never render the table of contents (`DocsToc`) on desktop.
- No test checks left-nav horizontal overflow or label wrapping.

---

## 4. Hub cards (`DocsHubData`, `DocsProjectBlock`)

**Files & lines:**
- `src/features/docs/components/docs-hub-data.tsx:11-62`
- `src/features/docs/components/docs-project-block.tsx:17-74,148-196`
- `src/features/docs/docs-catalog.ts:63-65` (`docsReferenceTitle`)
- `apps/api/src/modules/docs/docs.reads.ts:295-319` (`readCatalog`)
- `apps/api/src/modules/docs/docs.catalog.repository.ts:19-77` (`listCatalogEntities`, `listCatalogPages`)
- `apps/api/src/modules/docs/docs.catalog.ts:280-337` (`buildCatalog`)

**Current behaviour:**
`DocsHubData` (`docs-hub-data.tsx:11-62`) fetches up to `DOCS_HUB_PROJECT_LIMIT = 25` Projects via `projects.projects.list(orgId, { limit: 25 })`, loads `loadDocsCatalog(orgId, project.id)` for each in parallel, filters to `!result.error && result.data && catalogHasPages(result.data)` (`32-36`), and renders a `<DocsProjectBlock>` per Project (`50-57`), showing `<DocsSearchForm>` only when `readable.length === 1` (`37-42`, evaluated on `readable` before `catalogHasPages` filtering). `DocsProjectBlock` (`docs-project-block.tsx:17-196`) renders three rows per Project:
1. **Start here** (`startHereCards`, `29-50`): optional `'Overview'` card (`subtitle: null`, no count) if `projectOverviewPageKey !== null`, plus non-reference `projectSets` (skipping `'overview'` if `projectOverviewPageKey !== null`), each showing `set.label` and `subtitle: pagesLabel(set.pageCount)` (`"{count} page"` / `"{count} pages"`).
2. **Product cards** (`148-184`, filtered by `productHasPages`): `product.name` link, optional `product.summary` (`line-clamp-2`), and a wrapped list of `product.sets` links (`{set.label}`) with **no page counts**.
3. **Reference** (`referenceCards`, `53-74`): project and product reference sets titled via `docsReferenceTitle(set.label, owner)` (`src/features/docs/docs-catalog.ts:63-65`: `` `${setLabel} · ${owner}` `` — suffixing `· {catalog.project.name}` or `· {product.name}`), each with `subtitle: pagesLabel(set.pageCount)`.

All counts and summaries come from `GET .../docs/catalog` via `readCatalog` (`docs.reads.ts:295-319`) -> `listCatalogEntities` + `listCatalogPages` (`docs.catalog.repository.ts:19-77`, excluding archived entities and excluding stubs/non-reader pages via `AND: [READER_PAGE, { NOT: STUB_UNIT_PAGE }]` at `50`) -> `buildCatalog` (`docs.catalog.ts:280-337`).

**Covering tests:**
- `src/features/docs/components/docs-hub-data.test.tsx`
- `src/features/docs/components/docs-catalog-ui.test.tsx:23-122`
- `src/features/docs/docs-catalog.test.ts:165-180`
- `apps/api/src/modules/docs/__tests__/docs.catalog.test.ts`
- `apps/api/src/modules/docs/__tests__/docs.reads.test.ts`

**Notes / surprises / unconfirmed:**
- `DocsHubData` checks `readable.length === 1` before filtering by `catalogHasPages`, and omits `<DocsSearchForm>` whenever multiple readable Projects exist.

---

## P2 — Reader vs maintainer content

## 5. Verification, approval, readiness, staleness, and provenance in the reader (`docs.maintain` checks)

**Files & lines:**
- Existing `docs.maintain` gates in reader routes/components:
  - `src/app/(app)/projects/[projectId]/docs/page.tsx:49-53,65,72-98`
  - `src/features/docs/components/docs-mode-toggle.tsx:21-56`
  - `src/app/(app)/projects/[projectId]/docs/[...key]/page.tsx:200,206-210`
  - `src/features/docs/components/docs-data.tsx:74-78,436-438`
  - `src/features/docs/components/docs-sources.tsx:4-44`
- Maintain-only approval location: `src/app/(app)/projects/[projectId]/docs/maintain/pages/[...key]/page.tsx:98-103`
- Ungated reader surfaces:
  - `src/features/docs/components/docs-trust-line.tsx:37-95` (`DocsInferredLabel`, `DocsTrustLine`)
  - `src/features/docs/components/docs-data.tsx:105-132,159-186,200,256-264,280,300-303,372`
  - `src/features/docs/components/docs-reference.tsx:614,624-629,638,671,963,1124,1142,1169`
  - `src/features/docs/components/docs-feature-links.tsx:38-50,63-65`
  - `src/features/docs/docs-units.ts:109-122` (`humanizeFieldName`, `BUSINESS_RULE_STATUS`)
  - `src/features/docs/components/docs-fields.tsx:21,49,72,102,265-287,351,427-525`
  - `src/features/docs/components/docs-about-page.tsx:13-62`
  - `src/app/(app)/projects/[projectId]/docs/[...key]/page.tsx:204-228` (`DocsAboutPage`, `DocsWhyData`, `DocsPageProvenanceData`)
  - `src/features/docs/components/docs-why-panel.tsx:10-135`
  - `src/features/projects/docs/project-docs-readiness-data.tsx:60-128` (`TracesToSection`)

**Current behaviour:**
Only two reader routes check `docs.maintain` today: `/projects/[projectId]/docs/page.tsx:49-53, 65` passes `canMaintain={canAccess(access, 'docs.maintain')}` to `DocsModeToggle` (hiding `Read`/`Maintain` links and blocking `localStorage` redirect to `/maintain`) and `DocsHomeData` (gating `Create page`), and `/projects/[projectId]/docs/[...key]/page.tsx:200, 206-210` passes `canMaintain` to `DocsEntityRelations` (`docs-data.tsx:436-438`, gating `/maintain/entities/...` hrefs) and directly gates `<DocsSources>` (`"Capabilities and sources"` JSON panel at `docs-sources.tsx:4-44`). `detail.approval` is not rendered anywhere in the reader (only on `/maintain/pages/[...key]/page.tsx:98-103`). Every other verification, readiness, staleness, or provenance signal in the reader renders **without** a `docs.maintain` check:
- `docs-trust-line.tsx:37-95` (`DocsTrustLine`, `DocsInferredLabel`) via `DocsPageTrustLine` (`docs-data.tsx:159-186, 200, 280`, including on archived `DocsTombstone`): renders `unit.status` (`'The code changed after this page was checked'`, `'Checked against the code on ...'`, `'Not yet checked against the code'`, `'Not documented yet'`), `'Written from indirect evidence'` (`DocsInferredLabel`) if any section has `provenance?.origin === 'agent-inferred'`, and `'Nobody decided this'` when `kind === 'business-rule' && ruleStatus === 'undefined'`.
- `docs-data.tsx`: `256-261` renders `<ProjectsNotice title="Needs attention" description="The software has changed since this documentation was verified." />` when `possiblyStale && !unit?.status`; `262-264` renders `<p className="text-fg-muted text-small">Incomplete</p>` when `detail.incomplete`; `105-132, 300-303, 372` (`DocsSectionHeading`) appends `' · Written from indirect evidence'` (`DocsInferredLabel`) when `block.prose?.provenance?.origin === 'agent-inferred' || (inferredFields && Object.keys(block.fields).length > 0)` or `section.provenance?.origin === 'agent-inferred'`.
- `docs-reference.tsx:614, 624-629, 638, 671, 963, 1124, 1142, 1169`: renders `'Inferred'` (`628`) on unreviewed `agent-inferred` error annotations, `{entry.status ?? 'No HTTP status'} · {entry.state}` (`614`), `'Needs a recovery description.'` (`638`), and `'Not documented yet'` across missing MCP/OpenAPI/TypeDoc/CLI/job-registry descriptions.
- `docs-feature-links.tsx:38-50, 63-65`: on `feature` pages, `businessRules` items render `<StatusChip tone=...>{reference.status}</StatusChip>` (`'specified'`/`'observed'`/`'undefined'`) and unresolved entries render `<p className="text-fg-muted text-small">Not documented yet</p>`.
- `docs-units.ts:118-122` (`BUSINESS_RULE_STATUS`) & `docs-fields.tsx:427-435, 464-473`: maps `'specified' -> 'Specified'` (`good`), `'observed' -> 'Observed in code'` (`warn`), `'undefined' -> 'Undecided'` (`bad`) and renders a pill badge at the top of `DocsFields` for `kind === 'business-rule'`.
- `docs-fields.tsx`: no `docs.maintain` check anywhere. Renders `openQuestions` (`436-441, 445-446, 513-525`) as a warn-soft `<div role="note">` `"Open questions"` callout on `business-rule`; renders `enforcedAt`, `notEnforced`, and `thrownBy` via generic `scalars` `<dl>` or `blocks` `<h3>{humanizeFieldName(name)}</h3>` + `FieldValue` (`448-512`), exposing internal `path#symbol` / file paths; renders `entryPoints` with `ENTRY_POINT_COLUMNS = ['type', 'label', 'source']` (`102, 265-287`) with `'source'` in `MONO_COLUMNS` (`21, 49`), exposing code paths/symbols in `<code>`; and uses `humanizeFieldName` (`docs-units.ts:109-116`, called at `docs-fields.tsx:72, 351, 479, 495`), a mechanical camelCase/snake_case splitter with no reader overrides (`'Enforced at'`, `'Not enforced'`, `'Thrown by'`, `'Open questions'`, `'Entity key'`).
- `docs-about-page.tsx:13-62`: gated only by `!archived && !hidden` in `[...key]/page.tsx:204-228`. Collapsed `<details>` `"About this page"` renders `docsPublicationLabel(detail.publication)` (`31`), `'Inferred'` (`32`), `'Orientation — unreviewed'` (`33`), `'Revision history'` link (`51-58`), and children `<DocsWhyData>` (`[...key]/page.tsx:213` -> `DocsWhyPanel`, `docs-why-panel.tsx:10-135` with decisions/plans/runs) and `<DocsPageProvenanceData>` (`[...key]/page.tsx:221` -> `TracesToSection`, `project-docs-readiness-data.tsx:60-128`).

**Covering tests:**
- `src/features/docs/components/docs-trust-line.test.tsx`
- `src/features/docs/components/docs-reader.test.tsx`
- `src/features/docs/components/docs-feature-links.test.tsx`
- `src/features/docs/components/docs-units.test.tsx`
- `src/features/docs/components/docs-reference.test.tsx`
- `src/features/docs/components/docs-mode-toggle.test.tsx`
- `src/features/docs/components/docs-why-panel.test.tsx`
- `src/features/docs/components/docs-why-data.test.tsx`
- `src/app/(app)/projects/[projectId]/docs/[...key]/page.test.tsx:207-250` (`DocsAboutPage` + `DocsSources` permission gate)

**Notes / surprises / unconfirmed:**
- On `/projects/[projectId]/docs`, the `?q=` search branch (`page.tsx:72-98`) omits `DocsModeToggle` and passes no `canMaintain`.
- **Test gap:** `detail.incomplete` at `docs-data.tsx:262-264` has no test assertions in the P1–P2 suite.

---

## 6. Suppression of `detail.page.summary` when `purpose` exists

**Files & lines:**
- `src/features/docs/components/docs-data.tsx:281-286,305-309,335`
- `src/features/docs/docs-markdown.ts:104-110` (`docsPageMarkdown`)
- `src/features/docs/components/docs-set-view.tsx:96-100`
- `src/features/docs/components/docs-data.tsx:548-570,637-641` (prev/next & search result cards)

**Current behaviour:**
In `src/features/docs/components/docs-data.tsx:281-286`, `DocsDetail` renders `{detail.page.summary && !view.blocks.some((block) => 'purpose' in block.fields) ? <p ...>{detail.page.summary}</p> : null}`, suppressing the top-of-page `detail.page.summary` whenever any view block contains a `'purpose'` field. `purpose` itself renders inside its block at `docs-data.tsx:305-309` and is omitted from `DocsFields` (`335`).

**Covering tests:**
- None currently assert `summary` suppression (neither `src/features/docs/components/docs-reader.test.tsx` nor `src/features/docs/components/docs-units.test.tsx` covers it).

**Notes / surprises / unconfirmed:**
- **Inconsistency:** `docsPageMarkdown` (`src/features/docs/docs-markdown.ts:104-110`) does **not** suppress `detail.page.summary` when `purpose` exists (`if (detail.page.summary) parts.push(detail.page.summary)`).
- Set cards, prev/next links, and search result cards still display `item.summary` / `pageSummary` (`docs-set-view.tsx:96-100`, `docs-data.tsx:548-570, 637-641`).

---

## 7. Unresolved `unit:` keys and `entityKey` values in the reader

**Files & lines:**
- `src/features/docs/components/docs-feature-links.tsx:23-37,63-65`
- `src/features/docs/docs-feature-data.ts:44-82,100-118`
- `src/features/docs/components/docs-fields.tsx:200-203,221-236,298-328,347-382,474-512`
- `src/features/docs/components/docs-data.tsx:310-345`
- `sdk/src/docs-templates.ts:338-357,393-402,974-978,1023-1027,1305-1309,1363-1367,1436-1440,1495`

**Current behaviour:**
Codebase unit keys do not use a literal `"unit:"` prefix; they take the form `<kind>:<container>/<name>` (for example `business-rule:apps/billing-api/late-fees`, `sdk-method:sdk/issues/create`, `feature:./create-invoice`, `sdk-resource:issues`). Both `<kind>:<container>/<name>` unit keys and raw `entityKey` strings render unresolved in three places:
1. `docs-feature-links.tsx:23-37, 63-65` (with `docs-feature-data.ts:44-76, 100-118`): on `feature` pages (`businessRules`, `dependsOn`), when `references.get(key)` is `undefined` (missing, stub, archived, non-`business-rule` rule target, or hidden page), `{reference?.title ?? key}` outputs the raw key verbatim alongside `"Not documented yet"`. (Nuance: if a `dependsOn` `entityKey` resolves to a `SoftwareEntity` without a published page, `docs-feature-data.ts:81-82` displays `entity.name` with `pageKey: null` + `"Not documented yet"` instead of the raw key.)
2. `docs-fields.tsx:200-203, 221-236` (`methods` on `sdk-resource`): string array entries render `<Link href={methodHref(base, item)}>{item}</Link>`, showing the raw unit key (e.g. `sdk-method:sdk/issues/create`) as the visible link label while `methodHref` only rewrites the `href`.
3. `docs-fields.tsx:298-328, 347-382, 474-512` (generic field renderer): because only `feature` (`businessRules`, `dependsOn` at `docs-data.tsx:310-345`) and `methods` have special cases, every other template cross-reference field (`sdk/src/docs-templates.ts`) renders raw unit keys or `entityKey` values directly in lists, `<dl>` scalars, or `FieldTable` columns (e.g., `Entity key` via `humanizeFieldName('entityKey')`): `overview` (`parts`, `dependsOn`, `quickstart`, `338-357`), `architecture` (`containers` `{name,kind,entityKey,responsibility}[]` and `dependencies` `{name,entityKey,why}[]`, `393-402`), `workflow` (`participants` `{name,kind,entityKey}[]`, `1023-1027`), `feature` (`related`, `974-978`), `sdk-method` (`resource`, `1305-1309`), `ui-surface` (`actions` `{control,does,feature}[]` raw unit key in `feature` column, `1363-1367`), `runbook` (`service`, `1436-1440`), and `quickstart` (`next`, `1495`).

**Covering tests:**
- `src/features/docs/components/docs-feature-links.test.tsx:272-294,348-377`
- `src/features/docs/components/docs-units.test.tsx:449,474-475` (`methods` link text = `'sdk-method:sdk/issues/create'`)

**Notes / surprises / unconfirmed:**
- **Contradiction:** Search (`rg "unit:"` across `src/features/docs`, `apps/api/src/modules/docs`, `sdk/src`) found no literal `"unit:"` prefix; keys use `<kind>:<container>/<name>`.
- **Test gap:** No tests check unresolved rendering of `architecture`, `workflow`, `overview`, `related`, `actions`, `quickstart`, `runbook`, or `resource` keys.

---

## P3 — Reference navigation

## 8. Menu computation in `apps/api/src/modules/docs/docs.catalog.ts`

**Files & lines:**
- `apps/api/src/modules/docs/docs.catalog.ts:77` (`GENERAL`), `88-90` (`compareName`), `91-96` (`navigationOrder`), `248-254` (`sortedByNavigation`), `397-413` (`groupRef`, `titleCase`, `mcpToolGroupFromName`), `420-456` (`apiResourceFromPath`, `apiOperation`), `458-496` (`sdkOperation`, `OPERATION_RANK`), `501-503` (`isHandWritten`), `519-771` (`buildSetMenu`, `sdkGroupOfResource`, `menuEntry`, generated items, `subtree`, `categoryRank`), `774-803` (`basicsGroup`), `806-836` (`openApiOperationsFrom`, `errorCodesFrom`, `mcpToolsFrom`)
- `src/features/docs/components/docs-reference.tsx:570-594,712-713,781`

**Current behaviour:**
`buildSetMenu` (`apps/api/src/modules/docs/docs.catalog.ts:519-771`) transforms reader-visible pages into grouped, sorted menu items for one `(product, setKey)`, delegating per-page placement to `menuEntry` (`550-603`) unless a page carries a matching generated snapshot (`609-654`). Every `grouping` uses `GENERAL = { key: 'general', title: 'General' }` (`77`) as fallback, except `'none'` (`552-553`, which uses `{ key: set.key, title: set.label }`). Within reference groups (`694-701`), items sort by `OPERATION_RANK = { object: 0, create: 1, retrieve: 2, update: 3, list: 4, delete: 5 }` (`489-496`, `operation === null` -> `6`) then `compareName` (`88-90`, locale/lexicographic by `title`); non-reference sets (`702-710`) sort by `categoryRank` (Project `'guides'` hand-written pages matched case-insensitively against `input.categoryGroups`, `684-693`), `navigationOrder` (`91-96`), then `title`, while hand-written child pages (`isHandWritten`, `501-503`) indent via `subtree` (`657-681, 722-743`). Groups sort (`745-753`) with normal groups at rank `0`, `'general'` at rank `1`, and `'errors'` in `'api-reference'` pinned last at rank `2`, tie-broken by `compareName`.

Exact grouping, item, and Basics rules:
- **`api-resource`** (`567-582`): `group = entityGroup(page, 'api-resource', false) ?? apiResourceFromPath(path) ?? GENERAL`; `method = text(page.fields, 'method')?.toUpperCase() ?? null`; `path = text(page.fields, 'path')`; `object = page.unitKind === 'data-model'`; `operation = object ? 'object' : apiOperation(method, path)`. `apiResourceFromPath(path)` (`420-432`) returns `null` if `!path`, strips `^\/+`, `^v\d+\/`, `^organizations\/\{[^}/]+\}\/?`, `^projects\/\{[^}/]+\}\/(?=.)`, and `^integration\/(?=.)`, takes the first `/` segment (returning `null` if empty or `{param}`), strips trailing `\.[a-z]+$`, and `titleCase`s (`400-406`, splits on `/[-_]+/`). `apiOperation(method, path)` (`434-456`) uses `ENDS_IN_PARAM = /\{[^}/]+\}\/?$/`: `POST` -> `item ? null : 'create'`, `GET` -> `item ? 'retrieve' : 'list'`, `PATCH`/`PUT` -> `'update'`, `DELETE` -> `'delete'`, else `null`.
- **`sdk-resource`** (`583-596`): if `page.unitKind === 'sdk-resource'`, group is `sdkGroupOfResource(page)` (`547-548`: `groupRef(text(page.fields, 'name') ?? page.title)`) with `operation: 'object'`. Otherwise it finds a sibling `sdk-resource` page sharing non-null `page.entityId` (`586-588`), else `text(page.fields, 'resource')`, else `GENERAL`, with `operation: sdkOperation(page)` (`458-487`, inspecting the last `.`-segment of the `unitKey` identity's final `/` part, then `page.title`: `create`, `get|retrieve -> retrieve`, `update`, `list`, `delete`, else `null`).
- **`tool-group`** (`597-601`): non-generated pages group by `page.title.includes('_') ? mcpToolGroupFromName(page.title) : GENERAL`; `mcpToolGroupFromName(name)` (`409-413`) takes `name.split('_')[0] ?? ''`, applies `titleCase`, and falls back to `GENERAL` if empty.
- **`command`** (`562-566`): extracts second whitespace token from `fields.usage` (`usage?.split(/\s+/)[1]`); uses `groupRef(word)` (`397-399`) else `GENERAL`.
- *(Other groupings in `552-561`: `none`, `area` [`entityGroup(page, 'area', true) ?? GENERAL`], `subsystem` [`entityGroup(page, 'subsystem', true) ?? GENERAL`], `owner` [`text(page.fields, 'owner') ?? GENERAL`].)*
- **Generated OpenAPI items** (`610-626`): expands `page.snapshot.openapi` (`openApiOperationsFrom` `806-817`) into `group: apiResourceFromPath(operation.path) ?? GENERAL`, `title: operation.summary?.trim() || `${operation.method.toUpperCase()} ${operation.path}``, `summary: null`, `anchor: operation.operationId`, `method: operation.method.toUpperCase()`, `operation: apiOperation(operation.method, operation.path)`.
- **Generated Error catalog items** (`627-639`): expands `page.snapshot.errors` (`errorCodesFrom` `820-826`, excludes `state === 'removed'`) into `group: { key: 'errors', title: 'Errors' }`, `title: error.code` (raw `error.code`), `summary: error.message`, `anchor: error.code`, `operation: null`, `method: null`.
- **Generated MCP tool registry items** (`640-652`): expands `page.snapshot.mcpTools` (`mcpToolsFrom` `829-836`) into `group: mcpToolGroupFromName(tool.name)`, `title: tool.name` (raw tool name), `summary: tool.description`, `anchor: tool.name`, `operation: null`, `method: null`.
- **Missing snapshot fallback** (`653`): if `page.snapshot?.openapi | errors | mcpTools` is missing/null, execution falls through to `push(...menuEntry(page), page)` (single item, `anchor: null`, typically under `'General'`).
- **Basics group** (`755-758, 774-803`): when `set.key === 'api-reference'`, `basicsGroup(input.pages)` finds the first `page.generator === 'openapi'` (via `sortedByNavigation`, `248-254`; returns `null` if none) and first `page.generator === 'error-catalog'`, returning `{ key: 'basics', title: 'Basics', items: [...] }` unshifted to index `0`: `Introduction` (`page = openapi`, `anchor: 'introduction'`), `Authentication` (`page = openapi`, `anchor: 'authentication'`), and optionally `Errors` (`page = errors`, `anchor: 'errors'`), all with `summary: null`.

**Covering tests:**
- `apps/api/src/modules/docs/__tests__/docs.catalog.test.ts:355-736,803-827`
- `apps/api/src/modules/docs/__tests__/docs.reads.test.ts:460-535`
- `apps/api/src/modules/docs/__tests__/docs.collectors.test.ts:1395-1465`

**Notes / surprises / unconfirmed:**
- **Broken Basics `#introduction` anchor:** `DocsReference` (`src/features/docs/components/docs-reference.tsx:712-713, 781`) only renders `<section id="introduction">` when `infoDescription !== null || serverUrls.length > 0`, which `apps/api/openapi/integration.json` omits — so `Basics -> Introduction` currently points to a nonexistent `#introduction` element.
- **Broken Basics `#errors` anchor:** `DocsReference` `error-catalog` branch (`src/features/docs/components/docs-reference.tsx:570-594`) sets `id={entry.code}` on each error row, not `id="errors"` — so `Basics -> Errors` (`#errors`) has no matching element inside `DocsReference`.
- MCP and Error items carry `operation: null` (`rank 6`), so they sort purely alphabetically by raw `tool.name` / `error.code`.

---

## 9. Menu contract types and `docs-set-menu.tsx`

**Files & lines:**
- `sdk/src/types/docs-catalog.ts:40-85` (`DOCS_MENU_OPERATIONS`, `docsMenuOperationSchema`, `DocsMenuOperation`, `docsSetMenuSchema`, `DocsSetMenu`)
- `apps/api/src/modules/docs/docs.catalog.ts:498` (private `type MenuItem`)
- `src/features/docs/docs-catalog.ts:20,57-60,139-150` (`DocsMenuItem`, `docsMenuItemHref`, `selectedMenuItem`)
- `src/features/docs/components/docs-set-menu.tsx:19-82` (`DocsSetMenuNav`)

**Current behaviour:**
Menu contract types live in `sdk/src/types/docs-catalog.ts:40-85`: `DOCS_MENU_OPERATIONS = ['object', 'create', 'retrieve', 'update', 'list', 'delete'] as const`, `docsMenuOperationSchema` -> `DocsMenuOperation`, and `docsSetMenuSchema` (`object: 'projects.docs-set'`, `product: { entityId, key, name } | null`, `set: { key, label, reference }`, `groups: [{ key, title, items: [{ pageId, pageKey, title, summary, anchor, operation, method, depth }] }]`) -> `DocsSetMenu`. The web adapter (`src/features/docs/docs-catalog.ts`) defines helper `DocsMenuItem` (`20`), `docsMenuItemHref` (`57-60`: `${docsPageHref(base, item.pageKey)}${item.anchor ? `#${encodeURIComponent(item.anchor)}` : ''}`), and `selectedMenuItem` (`139-150`: picks matching `pageId` and exact `anchor`, falling back to `items[0]`). The renderer component `DocsSetMenuNav` (`src/features/docs/components/docs-set-menu.tsx:19-82`) renders `"No pages yet."` when `groups.length === 0`, uppercase group headings (`40-42`), indented `<li data-depth={item.depth}>` rows (`47-58`, `paddingLeft: 0.5 + depth * 0.75 rem` when `depth > 0`), `aria-current="page"` on the active link (`53`), an uppercase monospace `item.method` pill when non-empty (`65-69`), and `<span className="min-w-0">{item.title}</span>` (`70`).

**Covering tests:**
- `sdk/src/types/docs-catalog.test.ts`
- `src/features/docs/docs-catalog.test.ts`
- `src/features/docs/components/docs-catalog-ui.test.tsx:150-280`

**Notes / surprises / unconfirmed:**
- **`MenuItem` vs `DocsMenuItem`:** `MenuItem` is **not** exported in `sdk/src/types/docs-catalog.ts`; `type MenuItem` is a private alias in `apps/api/src/modules/docs/docs.catalog.ts:498`, while the frontend exports `DocsMenuItem` (`src/features/docs/docs-catalog.ts:20`).
- `DocsSetMenuNav` never displays `item.summary` or `item.operation` labels — it renders `item.title` verbatim without truncation (`min-w-0` only), passing raw `tool.name`, `error.code`, or long titles directly into the sidebar label.

---

## 10. `apps/api/openapi/integration.json` and `buildIntegrationOpenApi()`

**Files & lines:**
- `apps/api/openapi/integration.json:1-2572` (samples at `:17-108`, `:2296-2354`, `:2451-2478`)
- `apps/api/src/modules/integration/integration.openapi.ts:44-222` (`INTEGRATION_OPERATIONS`), `233-290` (`buildIntegrationOpenApi`)

**Current behaviour:**
`apps/api/openapi/integration.json` (2,572 lines; OpenAPI `3.1.0`, `info: { title: '876 Projects Integration API', version: '1.0.0' }`, no `info.description`, no `servers`) contains **22 operations**, matching `INTEGRATION_OPERATIONS` in `apps/api/src/modules/integration/integration.openapi.ts:44-222`:
- `summary`: **22 / 22**
- `operationId`: **22 / 22** (all `integration.*`)
- `tags`: **0 / 22**
- `description` (operation-level): **0 / 22** (every operation only has `responses.default.description: "The response schema is not declared in this operation registry."`; the 6 other `"description"` occurrences in `paths` are JSON Schema `properties.description` fields for object payloads)
- `example` / `examples`: **0 / 22** (0 occurrences in the entire file)

`buildIntegrationOpenApi()` (`apps/api/src/modules/integration/integration.openapi.ts:233-290`) converts `:param` to `{param}` (`236`), populates `operationId`, `summary`, `security: [{ integrationBearer: [] }]`, `'x-required-scopes'`, placeholder `responses.default` (`237-248`), path/query `parameters` via `z.toJSONSchema(contract, { unrepresentable: 'any' })` (`249-265`), and `requestBody` via `z.toJSONSchema(operation.body, { unrepresentable: 'any' })` (`266-274`). It never emits `tags`, operation `description`, `example`/`examples`, `info.description`, or `servers` (`280-289`).

Three verbatim samples from `apps/api/openapi/integration.json`:
1. `apps/api/openapi/integration.json:17-108` (`GET /v1/integration/projects`): `"operationId": "integration.listProjects"`, `"summary": "List projects visible to the integration client."`, 7 query `parameters` (`33-107`: `status`, `lead`, `q`, `include_archived`, `limit`, `starting_after`, `ending_before`), `"x-required-scopes": ["projects:read"]`, placeholder `responses.default`, no `tags`/`description`/`examples`.
2. `apps/api/openapi/integration.json:2296-2354` (`POST /v1/integration/webhook-endpoints`): `"operationId": "integration.createWebhookEndpoint"`, `"summary": "Register a webhook endpoint."`, JSON `requestBody` schema (`url`, `eventTypes`, `secret`, `enabled`), `"x-required-scopes": ["webhooks:manage"]`, placeholder `responses.default`, no `tags`/`description`/`examples`.
3. `apps/api/openapi/integration.json:2451-2478` (`DELETE /v1/integration/webhook-endpoints/{endpointId}`): `"operationId": "integration.deleteWebhookEndpoint"`, `"summary": "Delete a webhook endpoint."`, path param `endpointId`, `"x-required-scopes": ["webhooks:manage"]`, placeholder `responses.default`, no `tags`/`description`/`examples`.

**Covering tests:**
- `apps/api/src/modules/integration/__tests__/integration.openapi.test.ts:81-93`
- `apps/api/src/modules/integration/__tests__/integration.snapshot.test.ts`

**Notes / surprises / unconfirmed:**
- Zero `tags`, zero operation `description`s, zero `example`/`examples`, no `info.description`, and no `servers` exist in `integration.json`.

---

## 11. MCP tool registry (`mcp/src/tool-policy.ts` & `mcp-tool-registry`)

**Files & lines:**
- `mcp/src/tool-policy.ts:25-33,94-512` (`McpToolPolicyEntry`, 172 entries in `MCP_TOOL_POLICY`)
- `mcp/src/scripts/export-tool-registry.ts:24-54` (`exportToolRegistry`)
- `mcp/src/tool-snapshot.ts:11-33` (`collectMcpToolSnapshot`)
- `sdk/src/doc-generator-contracts.ts:120-131` (`mcpToolSnapshotSchema`)
- `sdk/src/doc-generators.ts:75-122` (`generateMcpToolRegistry`)
- `mcp/src/docs-collectors.ts:327-340` (`collectMcpTools`)
- `apps/api/src/modules/docs/docs.catalog.ts:640-652,829-836` (`mcpToolsFrom`, `buildSetMenu`)
- `mcp/src/docs-tool-text.ts:25-26` (`docs_check` description)

**Current behaviour:**
No MCP tool has a human title, and existing `description` strings are multi-sentence agent instructions rather than short sidebar labels. `McpToolPolicyEntry` in `mcp/src/tool-policy.ts:25-33` (`MCP_TOOL_POLICY` at `94-512`, 172 entries) stores only `{ access, capability, profiles, resource?, unscoped? }`. Across all 223 string-literal `server.registerTool(...)` calls (226 total `registerTool` calls) in `mcp/src/**/*.ts`, **0** define a `title` property before `inputSchema`, and `exportToolRegistry()` (`mcp/src/scripts/export-tool-registry.ts:24-54`), `collectMcpToolSnapshot()` (`mcp/src/tool-snapshot.ts:11-33`), and `mcpToolSnapshotSchema = z.strictObject({ name, description, inputSchema, outputSchema })` (`sdk/src/doc-generator-contracts.ts:120-131`) all drop or forbid extra properties. `generateMcpToolRegistry` (`sdk/src/doc-generators.ts:75-122`) renders `tool.name` and `firstLine(tool.description)` in its Markdown table; `collectMcpTools` (`mcp/src/docs-collectors.ts:327-340`), `mcpToolsFrom`, and `buildSetMenu` (`docs.catalog.ts:829-836, 640-652`) pass `tool.name` as menu `title` and `tool.description` as `summary`. Across 219 single-string literal tool descriptions in `mcp/src/`, lengths span **29–714 chars (avg 162.2)** — e.g. `code_attribution_get`: `'Show file or session attribution (harness, model, Brief, Run, commits). Pass repository with path for a file, or execution for a session.'`; `goal_create`: `'Create a Goal after a bounded goals_list search. Use only for a meaningful result spanning several Issues with recognizable exit criteria. ...'`; `docs_check` (`mcp/src/docs-tool-text.ts:25-26`): 291 chars.

**Covering tests:**
- `mcp/src/tool-policy.test.ts`
- `mcp/src/tool-snapshot.test.ts`
- `mcp/src/docs-collectors.test.ts:1074-1155`
- `mcp/src/docs-collector-tools.test.ts:210-255`
- `sdk/src/doc-generators.test.ts:22-74`
- `apps/api/src/modules/docs/__tests__/docs.generators.test.ts`
- `apps/api/src/modules/docs/__tests__/docs.collectors.test.ts:1395-1465`
- `src/features/docs/components/docs-reference.test.tsx:173,549-565`

**Notes / surprises / unconfirmed:**
- `mcpToolSnapshotSchema` uses `z.strictObject`, which rejects a `title` property unless updated alongside the exporter and collector.

---

## 12. Error registry human titles

**Files & lines:**
- `sdk/src/shared/core/types/errors.ts:21-25` (`ErrorDef`)
- `apps/api/src/http/errors.ts:4-1791,1799,1810` (`PROJECTS_ERRORS`, `ProjectsError`, `ErrorOptions`)
- `sdk/src/shared/core/lib/errors/*.ts` (e.g., `auth.ts:8-60`, `work.ts:4-65`), `linear-compat.errors.ts`, `delivery.delegation-errors.ts`, `sdk/src/shared/account/errors.ts`
- `mcp/src/docs-collectors.ts:75-167` (`collectErrorRegistry`)
- `sdk/src/doc-generator-contracts.ts:43-57` (`errorCatalogEntrySchema`)
- `sdk/src/doc-generators.ts:573-608` (`generateReference` `'error-catalog'`)
- `apps/api/src/modules/docs/docs.catalog.ts:627-639,820-826` (`errorCodesFrom`, `buildSetMenu`)

**Current behaviour:**
**No — errors do not have human titles.** `ErrorDef` (`sdk/src/shared/core/types/errors.ts:21-25`) is `{ message: string; httpStatus: HttpStatusCode; description?: string }`. In `apps/api/src/http/errors.ts`, all **418** entries in `PROJECTS_ERRORS` (`4-1791`) use only `{ message, httpStatus }` (0 entries define `description` or `title`; the only `description?: string` in that file is on `ProjectsError` / `ErrorOptions` at `1799, 1810`). Across all 47 scanned error files (`sdk/src/shared/core/lib/errors/*.ts`, `apps/api/src/http/errors.ts`, `linear-compat.errors.ts`, `delivery.delegation-errors.ts`, `sdk/src/shared/account/errors.ts`), **0** `title:` fields exist. The collector/generator pipeline (`collectErrorRegistry`, strict `errorCatalogEntrySchema`, `generateReference` case `'error-catalog'`, `errorCodesFrom` and `buildSetMenu`) extracts `{ code, domain, message, status, retryable, owner, state, renamedTo? }` and sets menu `title: error.code` and `summary: error.message`.

**Covering tests:**
- `mcp/src/docs-collectors.test.ts:95-145`
- `sdk/src/doc-generators.test.ts:525`
- `apps/api/src/modules/docs/__tests__/docs.catalog.test.ts:263,490-533`
- `src/features/docs/components/docs-reference.test.tsx:21`

**Notes / surprises / unconfirmed:**
- All 418 `PROJECTS_ERRORS` entries lack `title` and `description`, leaving raw `error.code` as the only label in the Errors menu group.

---

## 13. Doc set placement (`docsSetForPage`, `DOCS_SETS`) and Next.js vs Express `endpoint` distinction

**Files & lines:**
- `sdk/src/docs-templates.ts:53` (`DOCS_UNIT_ENTITY_SHAPE.endpoint`), `1614-1720` (`DOCS_SETS`), `1657-1663` (`api-reference`), `1722-1729` (`SET_BY_KIND`, `SET_BY_GENERATOR`), `1735-1744` (`docsSetForPage`)
- `apps/api/src/modules/docs/docs.catalog.ts:145-172` (`findProducts`), `204-230` (`createPlacer.place`)
- `sdk/src/docs-rules.ts:93-106` (`'http-route'`)
- `apps/api/src/modules/docs/docs.units.ts:47-55` (`suggestedKind`)
- `apps/api/src/modules/docs/docs.unit-entity.ts:41-72` (`resolveUnitEntity`)
- `apps/api/src/modules/docs/docs.init.ts:62-68,191-207` (`planDetails`)
- `sdk/src/software-detection.ts:10-46`

**Current behaviour:**
`DOCS_SETS` (`sdk/src/docs-templates.ts:1614-1720`) defines the 12 doc sets with static `kinds`, `generators`, `grouping`, and `reference` flags (`api-reference` at `1657-1663`: `kinds: ['endpoint', 'event', 'data-model', 'error']`, `generators: ['openapi', 'error-catalog', 'schema']`, `grouping: 'api-resource'`, `reference: true`). `docsSetForPage({ unitKind, generator })` (`1735-1744`) places a page by `page.generator` first (`SET_BY_GENERATOR`, `1725-1729, 1739-1742`), then by `page.unitKind` (`SET_BY_KIND`, `1722-1724, 1743`), returning `null` if neither matches; `createPlacer.place(page)` (`docs.catalog.ts:204-230`) walks `entity.parentEntityId` up to the owning `product` (`findProducts`, `145-172`) and maps `docsSetForPage(...) ?? 'guides'` (`222-226`). **Nothing** in doc set placement, rules, templates, unit classification, or entity shaping distinguishes a Next.js web app route (`src/app/api/**`) from an Express API route (`apps/api`) for an `endpoint` page:
- `docsSetForPage` (`sdk/src/docs-templates.ts:1735-1744`) inspects only `{ unitKind, generator }` — never file path, framework, or product — so every `'endpoint'` page goes to `api-reference`.
- `DOCS_RULES` `'http-route'` (`sdk/src/docs-rules.ts:93-106`) intentionally matches **both** Next.js App Router routes (`/(?:^|\/)app\/(?:.*\/)?route\.[cm]?[jt]s$/`) and Express routes (`/(?:^|[/.])(?:routes?|controllers?|handlers?)(?:[/.]|$)/`) with `kind: 'endpoint'`.
- `suggestedKind` (`apps/api/src/modules/docs/docs.units.ts:47-55`) maps both `/routes?/` and `/api/` to `'endpoint'`; `DOCS_UNIT_ENTITY_SHAPE.endpoint` (`sdk/src/docs-templates.ts:53`, `{ creates: { kind: 'api-resource', profile: 'http-api' } }`), `resolveUnitEntity` (`docs.unit-entity.ts:41-72`), and `planDetails` (`docs.init.ts:191-207`) handle them identically.
- The only downstream difference in the catalog is which **product** (`product` field via `findProducts` + `walkUp` in `docs.catalog.ts:145-221`) owns the page's bound Software entity on the Software map (if Next.js web app and `apps/api` service are mapped separately; note `docs.init.ts:62-68` skips `.` when nested containers exist, and `software-detection.ts:10-46` detects `http-api` on `next` at `'low'` confidence vs `'medium'` on `express`).

**Covering tests:**
- `sdk/src/docs-templates.test.ts:246-294`
- `apps/api/src/modules/docs/__tests__/docs.catalog.test.ts:77-252,829-842`
- `apps/api/src/modules/docs/__tests__/docs.reads.test.ts:460-534`
- `apps/api/src/modules/docs/__tests__/docs.reads.routes.test.ts:340-393`

**Notes / surprises / unconfirmed:**
- Because `docsSetForPage` ignores file path, container, and audience, any `endpoint` page for `src/app/api/**` is placed directly into `api-reference` alongside `apps/api` endpoints.

---

## P4 — Reference article and code panel

## 14. Reference article, parameters/body/responses/auth/permissions/dataScope rendering, curl/base URL, language tabs, and highlighting

**Files & lines:**
- `src/features/docs/components/docs-reference.tsx:122,184-187,236-280,377-477,529-1229`
- `src/features/docs/components/docs-code-panel.tsx:7-8,28-36,39-188`
- `src/features/docs/components/docs-fields.tsx:21,58-198,221-264,315-376,389-528`
- `src/features/docs/docs-page-view.ts:109-124,140-145,163-167,178,182-186`
- `src/features/docs/docs-units.ts:160-359`
- `src/features/docs/components/docs-data.tsx:144,154,331-359`
- `src/features/docs/components/docs-section-body.tsx:44-67`
- `src/components/ui/components/markdown.tsx:2,48-50`
- `src/components/ui/components/markdown-code-block.tsx:1-125`
- `src/components/ui/876.css:677`
- `package.json:126,132` (`rehype-highlight`, `swagger-ui-react`)
- `apps/api/openapi/integration.json:1-80`
- `apps/api/src/modules/integration/integration.openapi.ts`
- `mcp/src/docs-collectors.ts:246-321` (`collectOpenApi`)

**Current behaviour:**
Two separate rendering paths handle reference content:
1. **Collector snapshots (`DocsReference` in `docs-reference.tsx`):** handles `error-catalog`, `mcp-tool-registry`, `openapi`, `config`, `schema`, `typedoc`, `cli`, `job-registry`, and `storybook`. On `openapi` pages (`692-1052`), `info.description` renders via `<DocsSectionBody>` (`788`) and `servers` via `serverUrls` (`791-799`). `securitySchemes` render in a `Scheme | Type | Credential location` table (`807`) and aggregated `op.scopes` in a `Scope | Operations` table (`820`). Per operation, `operation.scopes` renders `"Required scopes: ..."` (`966-970`), `parameters` render via `parametersToSchema` (`450-477`) -> `<PropertyTable>` (`184-187`, headings `Property | Type | Requirement | Description`, bounded at `rows.length >= 200 || depth > 8` at `122`), `requestBody` renders via `<SchemaContent>` (`236-280`, media type heading + `<PropertyTable>` + `<SampleBlock>`), and `responses` split into `successResponses` (`/^2/`), `errorResponses` (`/^[45]/`), and `otherResponses` (`846-910`), rendering expandable `<details open={/^2/.test(status)}>` blocks under `Responses` / `Errors` with `x-error-codes` links to `${errorsHref}#${code}` (`995-1017`), followed by `Authentication` (`operation.security`, `1018-1037`).
2. **Authored `docs_write` unit pages (`DocsDetail` + `DocsFields` + `buildDocsPageView`):** `endpoint` `params` (and `parameters`/`args`/`flags`/`object`/`fields` via `PARAMETER_LIKE_FIELDS:93-100`) render through `ParameterTable` (`104-198`, columns `Name | Type | Requirement | Description`, indenting dotted names via `data-depth`). `endpoint` `permissions` (with a legacy alias mapping `fields.scopes -> fields.permissions` at `docs-fields.tsx:409-413`) and `errors` render as `<ul><li>` lists (`315-327`); `auth` and `dataScope` render in `<dl>` if `<80` chars or in prose `blocks` if `>=80` chars (`448-512`). When `examples.length > 0`, `buildDocsPageView` omits `CALLABLE_RIGHT_COLUMN_FIELDS` (`method`, `path`, `signature`, `usage`, `example`, `examples`, `response`, `responseExample`) from left-column `blockFields` (`109-145, 178`), moving `endpoint` `method` and `path` to the right `DocsCodePanel` header. **`requestBody` and `responses` on authored `endpoint` pages do NOT use `PropertyTable` or `SchemaContent`**: `DocsFields` renders generic object records via `<dl>` (`type — description`) or JSON `<pre>` (`347-376`).

- **Curl & base URL:** On `openapi` snapshots, `buildOpenApiCurl` (`docs-reference.tsx:403-448`) builds curl per operation from `document?.servers[0]?.url` and falls back to `'https://api.example.com'` (`410-414`) — **NOT `http://localhost:3000`**. It converts `:param` -> `{param}`, appends required `query` params, and adds `-H "Content-Type: application/json"` + `-d '...'` from `extractRequestBodyExample`. `apps/api/openapi/integration.json`, `buildIntegrationOpenApi()`, and `collectOpenApi()` (`mcp/src/docs-collectors.ts:246-321`) emit no `servers` array. Repo search found `localhost:3000` only in `.env.development`, `src/app/no-access/page.tsx:3`, `mcp/src/notice-appender.test.ts`, and historical planning docs — not in docs renderers. On authored `endpoint` pages, `codeExamplesFromFields` (`docs-units.ts:254-299`) never synthesizes curl; any curl/URL comes verbatim from authored `fields.example` / `fields.examples` (or falls back to an empty-code header entry with `method`/`path`).
- **Response examples:** Shown in both paths when present. On `openapi`, `extractFirstResponseExample` (`docs-reference.tsx:377-401`) grabs the first response example in object iteration order and attaches `{ response }` to the curl entry and matched `x-sdk-methods`/`sdkMethods` entries (`913-946`), plus `SchemaContent` shows per-status `<SampleBlock>`. On authored units, `extractFieldResponse` (`docs-units.ts:184-206`) reads `fields.response`, `fields.responseExample`, `fields.responses[*].example|body`, or `fields.returns.example`. `DocsCodePanel` (`79-80, 178-185`) renders `<p>Response</p>` + `<pre><code>{current.response}</code></pre>` whenever non-blank.
- **Language tabs:** `DocsCodePanel` (`109-143`) renders `role="tablist"` **only when `languages.length > 1`**, displaying raw `example.language` strings (case-insensitive match via `matchLanguage:28-36`), persisting to `localStorage` (`'docs.codeLanguage'`), and syncing panels via `CustomEvent('docs:code-language')` and `'storage'` (`51-68, 121-132`).
- **Syntax highlighter in `package.json`:** **Yes**: `"rehype-highlight": "7.0.2"` (`package.json:126`; plus `"swagger-ui-react": "5.34.0"` at `132`). `Markdown` (`markdown.tsx:2, 48-50`) uses `[rehypeHighlight, { detect: true, ignoreMissing: true }]` + `MarkdownCodeBlock` (rendered by `DocsSectionBody:51`), whereas `DocsCodePanel` and `DocsReference` `<pre>`/`SampleBlock` do **not** run syntax highlighting.

**Covering tests:**
- `src/features/docs/components/docs-reference.test.tsx`
- `src/features/docs/components/docs-units.test.tsx`
- `src/features/docs/components/docs-api-explorer.test.tsx`
- `src/features/docs/components/docs-reader.test.tsx`
- `src/features/docs/components/docs-data.test.tsx`
- `src/features/docs/docs-units.test.ts`
- `src/app/(app)/projects/[projectId]/docs/[...key]/page.test.tsx`
- `src/components/ui/components/markdown.test.tsx`
- `src/components/ui/components/markdown-code-block.test.tsx`

**Notes / surprises / unconfirmed:**
- **Contradiction:** `http://localhost:3000` is NOT in `buildOpenApiCurl` (fallback is `'https://api.example.com'`).
- OpenAPI `DocsReference` lacks `dataScope` and `permissions` (renders `securitySchemes`, `operation.security`, `operation.scopes` only); authored `endpoint` has `auth`, `permissions` (with `scopes` alias), and `dataScope`.
- `extractFirstResponseExample` scans `Object.values(map)` sequentially without explicitly prioritizing `2xx`.
- Authored `endpoint` `requestBody` and `responses` fall back to `<dl>`/`<pre>` rather than `SchemaContent`/`PropertyTable`.
- `DocsCodePanel` and `DocsReference` `<pre>`/`SampleBlock` do not use `rehype-highlight`.

---

## P5 — Templates and page kinds

## 15. `sdk/src/docs-templates.ts`: `defineDocsTemplate`, levels, `FIELD_SECTIONS`, sections, and `compactDocsTemplate()`

**Files & lines:**
- `sdk/src/docs-templates.ts:7-40` (`DOCS_DEPTHS`, `docsDepthRank`, `DOCS_UNIT_KINDS`), `123-126` (`FieldSpec`), `128-263` (`FIELD_SECTIONS`), `265-281` (`sectionKey`, `fieldSection`), `283-316` (`defineDocsTemplate`), `317-1502` (`DOCS_TEMPLATES`), `1503-1523` (`compactDocsTemplate`)
- `src/features/docs/docs-page-view.ts:163-167,182-186` (`feature` runtime section rename/addition)

**Current behaviour:**
`DOCS_DEPTHS` is `['basic', 'standard', 'extensive']` (`7`). `defineDocsTemplate(kind, modeledOn, mode, fields, sections, extra?)` (`283-316`) accepts `FieldSpec` entries shaped as `string` | `[type, description]` | `[type, level, description]`: `level` defaults to `'extensive'` when `name === 'example' || name === 'examples'` and otherwise `'standard'` unless explicitly set via a 3-tuple (`299-304`), and bare-string specs receive `` `${name}: observed ${kind} contract; state unknowns explicitly.` `` (`305-310`). `fieldSection` (`270-281`) maps a field to a section first by comparing `sectionKey(entry) === sectionKey(name)` (lowercase alpha-only) against `sections`, then falling back to `FIELD_SECTIONS[kind]?.[name]` (`128-263`, defined for **23 of 27 kinds**; `symbol`, `config`, `concept`, and `decision` omit it because field names match `sections` via `sectionKey`, though `config` also has fieldless `Precedence` and `Examples` sections), throwing `Docs template ${kind}: field ${name} has no section.` on mismatch. `compactDocsTemplate(kind, depth = 'extensive')` (`1503-1523`) filters `t.fields` to `docsDepthRank(f.level) <= docsDepthRank(depth)` and returns only:
1. `` `${kind} (${t.mode}; ${t.modeledOn})${t.purpose ? ` — ${t.purpose}` : ''}` ``
2. `` `Fields:\n- ${f.name}: ${f.type} — ${f.description}` `` per field when custom descriptions exist (enforced for all 27 kinds by `docs-templates.test.ts`), else semicolon list
3. `` `Sections: ${t.sections.join(', ')}` ``
4. Optional `` `Optional exhibits: ${t.exhibits.join(', ')}` ``

Agents receive **no** heading skeletons, worked examples, banned-phrase guidance, or slot word/length limits from `compactDocsTemplate()`.

**Sections per kind (all 27 `DOCS_UNIT_KINDS`):**
- `overview` (`318-382`): `['In plain words', 'Who uses it', 'What it does', 'What it is made of', 'What it depends on', 'Quickstart', 'Boundaries']`
- `architecture` (`383-430`): `['Context', 'Parts', 'Data flow', 'Data ownership', 'Constraints']`
- `module` (`431-463`): `['Responsibility', 'Public surface', 'Dependencies', 'Invariants']`
- `endpoint` (`464-534`): `['Request', 'Authentication', 'Parameters', 'Responses', 'Errors', 'Side effects', 'Example']`
- `data-model` (`535-567`): `['Fields', 'Relations', 'Indexes', 'Constraints']`
- `symbol` (`568-600`): `['Signature', 'Parameters', 'Returns', 'Throws', 'Example']`
- `component` (`601-638`): `['Usage', 'Props', 'Parts', 'Variants', 'Accessibility', 'Utilities']`
- `cli-command` (`639-671`): `['Usage', 'Arguments', 'Flags', 'Exit codes', 'Environment']`
- `config` (`672-684`): `['Keys', 'Precedence', 'Examples']`
- `error` (`685-732`): `['Meaning', 'Causes', 'Resolution', 'Retry behavior']`
- `event` (`733-775`): `['Payload', 'Producers and consumers', 'Delivery', 'Example']`
- `job` (`776-813`): `['Trigger', 'Inputs and outputs', 'Retries', 'Recovery']`
- `concept` (`814-841`): `['Definition', 'Invariants', 'Relationships', 'Examples']`
- `how-to` (`842-874`): `['Prerequisites', 'Steps', 'Verification', 'Troubleshooting']`
- `decision` (`875-907`): `['Status', 'Context', 'Decision', 'Consequences', 'Alternatives']`
- `feature` (`908-1007`): `['In plain words', 'How to use it', 'How it works', 'Options', 'Rules', 'What it changes', 'When it fails', 'Limits', 'Check it works', 'Related']` *(Note: `docs-page-view.ts:163-167, 182-186` renames `'Rules'` -> `'The rules it follows'` and adds `'What it is built on'` for `dependsOn` at render time.)*
- `workflow` (`1008-1067`): `['In plain words', 'Trigger', 'Sequence', 'Side effects', 'Failure paths', 'Completion']`
- `business-rule` (`1068-1129`): `['In plain words', 'Rule', 'Inputs and outcome', 'Edge cases', 'Where it is enforced', 'Open questions']`
- `integration` (`1130-1169`): `['Purpose', 'Operations', 'Authentication', 'Data shared', 'Failure behaviour', 'Configuration']`
- `sdk-resource` (`1170-1200`): `['Overview', 'The object', 'Methods']`
- `metric` (`1201-1247`): `['Definition', 'How it is computed', 'Where it is shown']`
- `analytics-report` (`1248-1299`): `['What it answers', 'Columns', 'Filters']`
- `sdk-method` (`1300-1341`): `['Usage', 'Parameters', 'Returns', 'Errors', 'Examples']`
- `ui-surface` (`1342-1389`): `['What it is for', 'Layout', 'Actions', 'States']`
- `permissions` (`1390-1430`): `['Roles', 'Permissions', 'Data scope', 'Where it is enforced']`
- `runbook` (`1431-1473`): `['Deploy', 'Roll back', 'Health', 'Known failures']`
- `quickstart` (`1474-1501`): `['Before you begin', 'Steps', 'Result', 'Next']`

**Fields & sections of the 9 target templates:**
1. **`business-rule`** (`1068-1129`, mode `reference`, modeledOn `'Domain-driven design policy'`, exhibits `['model.scenarios', 'diagram.states']`):
   - `purpose`: `string` (`standard`) -> `In plain words`
   - `rule`: `string` (`standard`) -> `Rule`
   - `status`: `"'specified'|'observed'|'undefined'"` (`standard`) -> `Rule`
   - `triggers`: `string[]` (`standard`) -> `Rule`
   - `inputs`: `{name,type,source}[]` (`standard`) -> `Inputs and outcome`
   - `outcome`: `string` (`standard`) -> `Inputs and outcome`
   - `formula`: `string` (`standard`) -> `Inputs and outcome`
   - `edgeCases`: `{case,behaviour}[]` (`extensive`) -> `Edge cases`
   - `enforcedAt`: `string[]` (`standard`) -> `Where it is enforced`
   - `openQuestions`: `string[]` (`standard`) -> `Open questions`
2. **`integration`** (`1130-1169`, mode `reference`, modeledOn `'C4 external system'`, exhibits `['diagram.sequence']`; all `standard` via 2-tuples):
   - `provider`: `string` -> `Purpose`
   - `direction`: `"'outbound'|'inbound'|'both'"` -> `Purpose`
   - `purpose`: `string` -> `Purpose`
   - `operations`: `string[]` -> `Operations`
   - `auth`: `string` -> `Authentication`
   - `dataShared`: `string[]` -> `Data shared`
   - `failureBehaviour`: `string` -> `Failure behaviour`
   - `config`: `string[]` -> `Configuration`
3. **`how-to`** (`842-874`, mode `how-to`, modeledOn `'Diataxis'`; all `standard`):
   - `goal`: `string` -> `Prerequisites`
   - `prerequisites`: `string[]` -> `Prerequisites`
   - `steps`: `string[]` -> `Steps`
   - `verification`: `string` -> `Verification`
   - `troubleshooting`: `string[]` -> `Troubleshooting`
4. **`endpoint`** (`464-534`, mode `reference`, modeledOn `'Stripe / OpenAPI'`):
   - `method`: `string` (`standard`) -> `Request`
   - `path`: `string` (`standard`) -> `Request`
   - `requestBody`: `schema` (`standard`) -> `Request`
   - `auth`: `string` (`standard`) -> `Authentication`
   - `permissions`: `string[]` (`standard`) -> `Authentication`
   - `dataScope`: `string` (`standard`) -> `Authentication`
   - `params`: `{name,in,type,required,default,description}[]` (`standard`) -> `Parameters`
   - `responses`: `{status:schema}` (`standard`) -> `Responses`
   - `errors`: `string[]` (`standard`) -> `Errors`
   - `sideEffects`: `string[]` (`standard`) -> `Side effects`
   - `example`: `string` (`extensive`) -> `Example`
5. **`feature`** (`908-1007`, mode `explanation`, modeledOn `'Stripe product guides'`, exhibits `['diagram.flow', 'explainer.steps', 'model.scenarios']`):
   - `basic` (4): `purpose` (`string` -> `In plain words`), `actors` (`string[]` -> `How to use it`), `entryPoints` (`{type,label,source}[]` -> `How to use it`), `behaviour` (`string[]` -> `How it works`)
   - `standard` (8): `preconditions` (`string[]` -> `How to use it`), `dependsOn` (`string[]` -> `How it works`), `options` (`{name,values,default,effect}[]` -> `Options`), `businessRules` (`string[]` -> `Rules`), `permissions` (`string[]` -> `Rules`), `effects` (`string[]` -> `What it changes`), `failures` (`{when,whatHappens}[]` -> `When it fails`), `limits` (`string[]` -> `Limits`)
   - `extensive` (4): `variants` (`{name,difference}[]` -> `Options`), `checkItWorks` (`string[]` -> `Check it works`), `examples` (`{situation,result}[]` -> `Check it works`), `related` (`string[]` -> `Related`)
6. **`workflow`** (`1008-1067`, mode `explanation`, modeledOn `'C4 dynamic diagram'`, exhibits `['diagram.sequence', 'diagram.states']`):
   - `purpose`: `string` (`standard`) -> `In plain words`
   - `trigger`: `string` (`standard`) -> `Trigger`
   - `participants`: `{name,kind,entityKey}[]` (`standard`) -> `Sequence`
   - `steps`: `{actor,action,sync,source}[]` (`standard`) -> `Sequence`
   - `sideEffects`: `string[]` (`standard`) -> `Side effects`
   - `failurePaths`: `{at,behaviour,recovery}[]` (`standard`) -> `Failure paths`
   - `idempotency`: `string` (`extensive`) -> `Failure paths`
   - `completion`: `string` (`standard`) -> `Completion`
7. **`permissions`** (`1390-1430`, mode `reference`, modeledOn `'Role and permission matrix'`):
   - `subject`: `string` (`standard`) -> `Roles`
   - `roles`: `{name,description}[]` (`standard`) -> `Roles`
   - `grants`: `{permission,roles,allows}[]` (`standard`) -> `Permissions`
   - `dataScope`: `string` (`standard`) -> `Data scope`
   - `enforcedAt`: `string[]` (`standard`) -> `Where it is enforced`
   - `notEnforced`: `string[]` (`extensive`) -> `Where it is enforced`
8. **`data-model`** (`535-567`, mode `reference`, modeledOn `'Prisma / SQL'`; all `standard`):
   - `name`: `string` -> `Fields`
   - `fields`: `{name,type,required,default}[]` -> `Fields`
   - `relations`: `object[]` -> `Relations`
   - `indexes`: `string[]` -> `Indexes`
   - `constraints`: `string[]` -> `Constraints`
9. **`sdk-method`** (`1300-1341`, mode `reference`, modeledOn `'Stripe API reference'`):
   - `resource`: `string` (`standard`) -> `Usage`
   - `signature`: `string` (`standard`) -> `Usage`
   - `since`: `string` (`extensive`) -> `Usage`
   - `parameters`: `{name,type,required,default,description}[]` (`standard`) -> `Parameters`
   - `returns`: `{type,description}` (`standard`) -> `Returns`
   - `errors`: `{code,when}[]` (`standard`) -> `Errors`
   - `examples`: `{language,title,code}[]` (`extensive`) -> `Examples`

**Covering tests:**
- `sdk/src/docs-templates.test.ts`
- `apps/api/src/modules/docs/__tests__/docs.units.test.ts`
- `src/features/docs/components/docs-units.test.tsx`
- `src/features/docs/docs-units.test.ts`

**Notes / surprises / unconfirmed:**
- Only 3 of the 27 kinds (`overview`, `feature`, `ui-surface`) define `basic`-level fields; `business-rule`, `integration`, `how-to`, `endpoint`, `workflow`, `permissions`, `data-model`, and `sdk-method` have **zero** `basic` fields (`integration`, `how-to`, and `data-model` are 100% `standard`; `endpoint`, `sdk-method`, `workflow`, `business-rule`, and `permissions` use `standard` + `extensive`).

---

## 16. `sdk/src/docs-archetypes.ts` (`DOCS_ARCHETYPES`) importers and navigation usage

**Files & lines:**
- Definition: `sdk/src/docs-archetypes.ts:4-113` (`DOCS_ARCHETYPES`: `['api-first', 'ui-first', 'service', 'cli', 'sdk', 'desktop', 'projects-app']`, `DEFAULT_ARCHETYPE_GROUPS:17-62`, `archetypeForProfile:67-90`, `composeCategoryGroups:96-113` with JSDoc at `92-95`)
- All 6 non-test importers:
  1. `sdk/src/index.ts:855` (`export * from './docs-archetypes.js'`)
  2. `sdk/src/contracts.ts:27-32` (`archetypeForProfile`, `composeCategoryGroups`, `DEFAULT_ARCHETYPE_GROUPS`, `DOCS_ARCHETYPES`)
  3. `sdk/src/types/docs.ts:13,47-86` (`docsArchetypeSchema`, `docsProjectConfigSchema`, `docsProjectConfigInputSchema`, `defaultDocsProjectConfig`)
  4. `sdk/src/software-detection.ts:8,173-202` (`archetypesForCapabilities`)
  5. `apps/api/src/modules/docs/docs.project-config.ts:2,15,30-109` (`getProjectConfig`, `updateProjectConfig`)
  6. `src/features/docs/components/docs-category-settings.tsx:5-6,64,85` (mounted on `src/app/(app)/projects/[projectId]/docs/maintain/page.tsx:21,139`)
- Navigation path: `apps/api/src/modules/docs/docs.reads.ts:353,365` -> `apps/api/src/modules/docs/docs.catalog.ts:526,684-693`

**Current behaviour:**
`DOCS_ARCHETYPES` is still actively exported, validated, editable in `/docs/maintain` (`DocsCategorySettings`), persisted via `docs.project-config.ts` (`categoryGroups` derived from `archetypes`), and read on every menu read (`docs.reads.ts:353, 365`). Inside `buildSetMenu` (`docs.catalog.ts:684-693`, `categoryRank`), however, `categoryGroups` **only** sorts top-level hand-written pages (`parentPageId === null`) case-insensitively by `page.title` when `productId === null && set.key === 'guides'`; it is not used for doc-set tabs (`DOCS_SETS`), product navigation (`productId !== null`), reference grouping, or any other doc set.

**Covering tests:**
- `sdk/src/docs-archetypes.test.ts`
- `sdk/src/types/docs.test.ts`
- `sdk/src/software-detection.test.ts`
- `sdk/src/resources/docs.test.ts`
- `src/features/docs/components/docs-category-settings.test.tsx`
- `src/app/api/projects/[projectId]/docs/project-config/route.test.ts`
- `apps/api/src/modules/docs/__tests__/docs.catalog.test.ts`
- `apps/api/src/modules/docs/__tests__/docs.persistence.integration.test.ts`
- `apps/api/src/modules/docs/__tests__/docs.reads.test.ts`
- `apps/api/src/modules/docs/__tests__/docs.reads.routes.test.ts`

**Notes / surprises / unconfirmed:**
- `'projects-app'` in `DEFAULT_ARCHETYPE_GROUPS` (`sdk/src/docs-archetypes.ts:58`) still includes `'Live'` (retired view).
- Despite being wired end-to-end through Maintain settings and `getProjectConfig`, `categoryGroups` only orders top-level Project `'guides'` hand-written pages.

---

## 17. Validation of page `title` and `summary` on `docs_write`

**Files & lines:**
- `sdk/src/types/docs-units.ts:28-50,73-83` (`docsUnitInputSchema`, `docsWriteUnitsInputSchema`)
- `mcp/src/docs-unit-tools.ts:460-471`
- `sdk/src/resources/docs.ts:186`
- `apps/api/src/modules/docs/docs.controller.ts:367`
- `apps/api/src/modules/docs/docs.units.repository.ts:291-301,325-335`
- `apps/api/src/modules/docs/docs.apply.ts:157-174`
- `apps/api/src/modules/docs/docs.content-contracts.ts:524-587,647-731` (`lintPatchSections`, `lintUnitWarnings`)

**Current behaviour:**
On `docs_write`, `docsUnitInputSchema` (`sdk/src/types/docs-units.ts:32-33`) validates `title: z.string().trim().min(1).max(300)` and `summary: z.string().trim().min(1).max(160)` at three boundaries: MCP `docs_write` argument parsing (`mcp/src/docs-unit-tools.ts:460-471`), SDK `writeUnits` (`sdk/src/resources/docs.ts:186` via `docsWriteUnitsInputSchema.parse(body)`), and HTTP `POST .../docs/units` (`apps/api/src/modules/docs/docs.controller.ts:367`). Downstream, `docs.units.repository.ts:291-301, 325-335` passes `unit.title` and `unit.summary` to `applyPatch` (`docs.apply.ts:157-174`) when creating a new page, where `applyPatch` re-checks `createPage.summary` (`trim().length === 0` or `> 160`, throwing `projects/invalid-request`), and updates `title: unit.title, summary: unit.summary` in `finalize`.

**Covering tests:**
- `sdk/src/docs-templates.test.ts`
- `apps/api/src/modules/docs/__tests__/docs.units.test.ts`
- `apps/api/src/modules/docs/__tests__/docs.units.repository.test.ts`
- `apps/api/src/modules/docs/__tests__/docs.units.integration.test.ts`
- `apps/api/src/modules/docs/__tests__/docs.apply.test.ts:278-323` (`createPage.summary` empty/whitespace/>160 rejection)
- `apps/api/src/modules/docs/__tests__/docs.content-contracts.test.ts`
- `mcp/src/docs-unit-tools.test.ts`

**Notes / surprises / unconfirmed:**
- **No title/summary style lints:** Only trimmed length (`1..300` for `title`, `1..160` for `summary`) is validated. `lintPatchSections` and `lintUnitWarnings` (`docs.content-contracts.ts:524-587, 647-731`) check only section headings/bodies and `quickstart` fields — no grammatical form, pattern, placeholder, or change-note lint runs on `title` or `summary`.
- `applyPatch` (`docs.apply.ts:157-174`) re-checks `createPage.summary` on new pages only, not `createPage.title` or updated-page `summary`.
- **Test gap:** No unit test directly asserts rejection of blank/`>300`-char `title` or `>160`-char `summary` on `docsUnitInputSchema` (that boundary test exists only for `createPage.summary` in `docs.apply.test.ts:278-323`).

---

## P6 — Write-time checks

## 18. `lintPatchSections`, `lintUnitWarnings`, D34 checks, and `docs_write` result flow

**Files & lines:**
- `apps/api/src/modules/docs/docs.content-contracts.ts:63-87` (`HARD_PATTERNS`), `94-131` (`SOFT_PATTERNS`), `524-587` (`lintPatchSections`), `589-609` (`findDocsChangeNotePhrases`), `647-731` (`lintUnitWarnings`)
- `sdk/src/docs-templates.ts:1751-1761` (`DOCS_CHANGE_NOTE_PHRASES`), `1769-1774` (`isDocsPlaceholder`), `1781-1814` (`missingDocsFields`)
- `apps/api/src/modules/docs/docs.unit-publication.repository.ts:155-168` (`validateBatch`)
- `apps/api/src/modules/docs/docs.units.ts:512-519` (`writeUnits`)
- `apps/api/src/modules/docs/docs.units.repository.ts:206-215,336-354` (`writeBatch`)
- `apps/api/src/modules/docs/docs.apply.ts:455` (`apply.data.warnings`)
- `mcp/src/docs-unit-tools.ts:117-154,471-523` (`formatDocsWrite`, `docs_write`)
- `apps/api/src/modules/projects/project-docs.service.ts:208-214,255` (`getProjectDocsReadiness`)

**Current behaviour:**
`lintPatchSections` (`apps/api/src/modules/docs/docs.content-contracts.ts:524-587`) validates non-removed patch sections against `HARD_PATTERNS` (`63-87`: `task-list`, `work-heading`, `report-heading`, skipping `report-heading` on historical sections matching `/\b(?:changelog|change log|migration|release[- ]notes)\b/i`) and empty non-null bodies (`empty-section`) as `errors`, plus `SOFT_PATTERNS` (`94-131`: `delivery-deixis`, `first-person`, `change-narration`, `issue-ref`, `time-relative`, `new-content`) and `minChars`/`maxChars` (`thin-section`, `oversize-section`) as `warnings`. Separately, `lintUnitWarnings` (`647-731`) skips `key === 'fields'` / `'Structured fields'` and emits non-blocking `DocsUnitWarning` items: `placeholder` (`isDocsPlaceholder` in `sdk/src/docs-templates.ts:1769-1774` matching empty/whitespace, `'{}'`, or `/^See\s+/i` with `< 12` whitespace tokens), `change-note` (`findDocsChangeNotePhrases` at `589-609` using `DOCS_CHANGE_NOTE_PHRASES` at `sdk/src/docs-templates.ts:1751-1761` outside fenced code blocks), and `thin-quickstart` (`countMarkdownSteps < 2 || !hasQuickstartResultText` on `quickstart` units or non-placeholder `Quickstart` sections on other units, excluding `quickstart:<key>` references); `isDocsPlaceholder` is also treated as missing by `missingDocsFields(..., 'extensive')` (`sdk/src/docs-templates.ts:1781-1814`). On `docs_write` (`mcp/src/docs-unit-tools.ts:471-523`), `validateBatch` (`docs.unit-publication.repository.ts:155-168`) runs `lintPatchSections` across every non-removed section of every unit patch in the batch and throws `PublicationEvidenceError('Batch contains invalid documentation content.')` if any non-`empty-section` error exists — which `writeUnits` (`docs.units.ts:512-519`) converts into a **batch-level** `projects/invalid-request` error (`toolError`, rolling back all units) — whereas `lintUnitWarnings` and `missingDocsFields` run **per unit** in `writeBatch`'s `finalize` (`docs.units.repository.ts:336-354`) and reach `formatDocsWrite` (`mcp/src/docs-unit-tools.ts:117-154`) and `result.data.published[i]`.

**Covering tests:**
- `apps/api/src/modules/docs/__tests__/docs.content-contracts.test.ts`
- `apps/api/src/modules/docs/__tests__/docs.unit-publication.repository.test.ts`
- `apps/api/src/modules/docs/__tests__/docs.units.repository.test.ts`
- `apps/api/src/modules/docs/__tests__/docs.units.test.ts`
- `apps/api/src/modules/docs/__tests__/docs.units.integration.test.ts`
- `apps/api/src/modules/docs/__tests__/docs.apply.test.ts`
- `sdk/src/docs-templates.test.ts`
- `mcp/src/docs-unit-tools.test.ts`

**Notes / surprises / unconfirmed:**
- **`lintPatchSections().warnings` dropped on `docs_write`:** `validateBatch` only inspects `.errors` (`docs.unit-publication.repository.ts:156-164`), and `publishBatch` never reads `apply.data.warnings` from `applyPatch` (`docs.apply.ts:455`). Thus `SOFT_PATTERNS`, `thin-section`, and `oversize-section` only return on direct `POST .../docs/pages/patch` calls, never on `docs_write`.
- **Batch error vs per-unit `errors[]`:** `lintPatchSections` hard errors fail the entire `docs_write` batch (`toolError`, `isError: true`); per-unit `result.errors[]` is populated only for `projects/docs-unit-owner-not-found` (`docs.units.repository.ts:206-215`), where that unit is skipped and valid siblings still publish.
- **Duplicate phrase lists:** `SOFT_PATTERNS['delivery-deixis']` (`docs.content-contracts.ts:95-100`) and `DOCS_CHANGE_NOTE_PHRASES` (`sdk/src/docs-templates.ts:1751-1761`) maintain separate phrase lists.
- `getProjectDocsReadiness` (`apps/api/src/modules/projects/project-docs.service.ts:208-214, 255`) also runs `docs.lintUnitWarnings` to flag `needsRewriting: true`. *(Unconfirmed test coverage: no test in `apps/api/src/modules/projects/__tests__/` was found exercising `project-docs.service.ts`'s `needsRewriting` branch.)*

---

## P7 — Requirement detection

## 19. `ruleFor()`, `extensive` rules, default depth, naming, and page reuse

**Files & lines:**
- `sdk/src/docs-requirements.ts:93-122` (`defaultName`), `145-168` (`ruleFor`), `173` (default depth), `178-183,204-338` (`resolveDocsRequirements`)
- `sdk/src/docs-rules.ts:160,206,243,297` (`permissions`, `runbook`, `ui-surface`, `DOCS_STATE_RULES.packageQuickstart`)
- Default depth sites: `sdk/src/docs-requirements.ts:173`, `sdk/src/types/docs-units.ts:97`, `sdk/src/preferences/catalog.ts:81`, `apps/api/src/modules/docs/docs.units.ts:98,167`, `docs.units.repository.ts:32`, `docs.coverage.ts:78`, `docs.requirements.ts:64`, `docs.brief.ts:40`, `docs.reconcile.ts:208`
- `apps/api/src/modules/docs/docs.requirements.ts:39-51` (`matchesRequirement`)
- `apps/api/src/modules/docs/docs.gaps.ts:145,293-297,317-328` (`computeDocsGaps`, `stateRequirementForEntity`)
- `apps/api/src/modules/docs/docs.units.ts:195-213`
- `apps/api/src/modules/docs/docs.units.repository.ts:187-190`
- `apps/api/src/modules/docs/docs.unit-entity.ts:41-70` (`resolveUnitEntity`)

**Current behaviour:**
`ruleFor()` (`sdk/src/docs-requirements.ts:145-168`) scans `DOCS_RULES` in array order and returns **only the first** rule matching `containerTypes`, `paths`, and `docsDepthRank(rule.minDepth) <= rank` (with `skippedHigherDepth` suppressing the `!rule.paths` catch-all `module` rule if a higher-depth path rule matched first, `156-163`). In `sdk/src/docs-rules.ts`, the rules with `minDepth: 'extensive'` are `permissions` (`160`), `runbook` (`206`), `ui-surface` (`243`), and `DOCS_STATE_RULES.packageQuickstart` (`id: 'package-quickstart'`, `297`), while `containerOverview` / `featureIssue` are `'basic'` and all other `DOCS_RULES` are `'standard'`. Default depth is `'standard'` across SDK and API (`sdk/src/docs-requirements.ts:173`, `sdk/src/types/docs-units.ts:97`, `sdk/src/preferences/catalog.ts:81`, `apps/api/src/modules/docs/docs.units.ts:98, 167`, `docs.units.repository.ts:32`, `docs.coverage.ts:78`, `docs.requirements.ts:64`, `docs.brief.ts:40`, `docs.reconcile.ts:208`). Requirement naming in `resolveDocsRequirements` (`178-183, 204-217`) uses `entityKey` when `input.owners?.[path]` provides one — naming **per owning entity** (`suggestedUnitKey = ${kind}:${containerPath}/${entityKey}`) — and otherwise uses `defaultName()` (`93-122`), which names **per file** stem (except `module` groups by directory). Page reuse in `matchesRequirement()` (`apps/api/src/modules/docs/docs.requirements.ts:39-51`) does **not** match by `entityId` alone: a usable (`unitStatus` not `'stub'` or `'stale'`) page satisfies a requirement only if `page.unitKey === req.suggestedUnitKey` (with fresh overlapping anchors) or `page.unitKind === req.kind` with a fresh `sourceAnchors` entry on one of `req.paths`.

**Covering tests:**
- `sdk/src/docs-requirements.test.ts`
- `apps/api/src/modules/docs/__tests__/docs.coverage.test.ts`
- `apps/api/src/modules/docs/__tests__/docs.gaps.test.ts`
- `apps/api/src/modules/docs/__tests__/docs.units.test.ts`
- `apps/api/src/modules/docs/__tests__/docs.reconcile.test.ts`
- `apps/api/src/modules/docs/__tests__/docs.brief.test.ts`
- `apps/api/src/modules/docs/__tests__/docs.unit-entity.test.ts`

**Notes / surprises / unconfirmed:**
- **Multiple requirements per path via state rules:** `resolveDocsRequirements` (`sdk/src/docs-requirements.ts:219-338`) evaluates `ruleFor()` **plus** `DOCS_STATE_RULES` (`containerOverview`, `featureIssue`, `packageQuickstart`) independently, so one path can still produce `> 1` requirement.
- **`computeDocsGaps` ignores `owners`:** `computeDocsGaps` calls `resolveDocsRequirements` without `owners` (`apps/api/src/modules/docs/docs.gaps.ts:293-297`), so path gaps use `defaultName` (file/directory) while `stateRequirementForEntity` (`145`) uses `entity.key`.
- **Entity page reuse nuance:** `docs.units.ts:195-213` never passes `entityId` into `evaluateRequirements`. Only `docs.gaps.ts:317-328` pre-filters by `entityId` and synthesizes `anchoredPaths` for a single unanchored page on the entity when `kindCounts.get(page.unitKind) === 1`. On `docs_write`, `docs.units.repository.ts:187-190` updates/creates pages strictly by `unitKey` (`resolveUnitEntity` in `docs.unit-entity.ts:41-70` attaches the page to the existing owning Software entity).
- No standalone `docs.requirements.test.ts` file exists.

---

## P8 — Guidance

## 20. Guidance definitions, seeding, Plan/Brief/Report templates, and post-seed release

**Files & lines:**
- `sdk/src/guidance/seed.ts:227-384` (`guides`), `486-508` (`defaults`), `557-569` (`cards`), `783-830,883-898` (`systemGuidanceSeed`)
- `sdk/src/guidance/agent-instructions.ts:16-69` (`AGENT_INSTRUCTIONS:16-23`, `WORKER_INSTRUCTIONS:25-35`, `ORCHESTRATOR_INSTRUCTIONS:37-55`)
- `sdk/src/guidance/contracts.ts:81-87` (`plan`), `354-360` (`brief`), `455-461` (`brief-small`), `480-539` (`brief-documentation`), `645-651` (`report-implementation`), `758-801` (`report-documentation`), `1094-1106` (`renderTemplateBody`)
- `sdk/src/guidance/delivery.ts:8-38` (`GUIDANCE_CARD_SLUGS`, `TRIGGER_CARDS`)
- `sdk/src/guidance/resolver.ts:93-99,184`
- `apps/api/src/modules/guidance/guidance.service.ts:211-225,932-1028` (`syncSeed`, release)
- `apps/api/src/modules/guidance/guidance.repository.ts:410`
- `apps/api/src/modules/guidance/guidance.routes.ts:60`
- `apps/api/src/modules/guidance/guidance.controller.ts:147,177-193`
- `sdk/src/resources/guidance.ts:324-344` (`client.guidance.admin.release`)
- `apps/api/src/scripts/sync-guidance.ts:1-8`
- `package.json:39,46` (`db:seed:deployment`, `guidance:seed`) and `apps/api/package.json:21`
- `apps/api/src/modules/delivery/delivery.context-service.ts:1345`
- `apps/api/src/modules/delivery/delivery.report-service.ts:169-214,332-345`

**Current behaviour:**
All four guidance items are defined in SDK guidance sources and seeded via `syncSeed()` (`apps/api/src/modules/guidance/guidance.service.ts:966-1028`), invoked by `apps/api/src/scripts/sync-guidance.ts:1-8` via `pnpm guidance:seed` (`package.json:46` / `apps/api/package.json:21`, also part of `pnpm db:seed:deployment` at `package.json:39`):
- `projects/progressive-docs`: defined in `guides` (`sdk/src/guidance/seed.ts:227-384`), mapped in `systemGuidanceSeed` (`783-800`) as `kind: 'guide'`, `enforcement: 'optional'`.
- `projects/cards/docs-loop`: defined in `cards` (`sdk/src/guidance/seed.ts:557-569` — **not** `sdk/src/guidance/cards.ts`), mapped in `systemGuidanceSeed` (`816-830`) as `kind: 'guide'`, `enforcement: 'optional'`, `bodyMarkdown: [card.summary, ...card.rules].join('\n\n')`.
- Agent instructions: defined in `sdk/src/guidance/agent-instructions.ts:16-69` (`AGENT_INSTRUCTIONS`, `WORKER_INSTRUCTIONS`, `ORCHESTRATOR_INSTRUCTIONS`), mapped in `defaults` (`sdk/src/guidance/seed.ts:486-508`) and `systemGuidanceSeed` (`801-815`) to `projects/agent-defaults` (`kind: 'core'`), `projects/worker-defaults` (`kind: 'rule'`), and `projects/orchestrator-defaults` (`kind: 'rule'`), `enforcement: 'optional'`.
- Plan/Brief/Report documentation sections: defined in `DOCUMENT_TEMPLATES` (`sdk/src/guidance/contracts.ts`) — `plan` section `documentation` (`81-87`, `use: 'recommended'`), `brief` section `docs` (`354-360`, `'recommended'`), `brief-small` section `docs` (`455-461`, `'recommended'`), `brief-documentation` (`480-539`), `report-implementation` section `docs` (`645-651`, `'recommended'`), and `report-documentation` (`758-801`) — rendered via `renderTemplateBody` (`1094-1106`) and mapped in `systemGuidanceSeed` (`sdk/src/guidance/seed.ts:883-898`) to `slug: templates/${template.key}`, `kind: 'template'`, `scopeType: 'organization'` (`scopeId: null`, `organizationId: null`), `enforcement: 'recommended'`. At runtime, `brief_context` injects `docs.formatBriefDocs(briefDocs)` (`delivery.context-service.ts:1345`) and implementation reports missing a Documentation heading have `documentationSection(published)` appended (`delivery.report-service.ts:169-214, 332-345`).

Post-seed release: inside `syncSeed()` (`guidance.service.ts:988-1025`), **only** `projects/cards/*` slugs (`docs-loop` included) are automatically released (`publish-canary` then `promote-stable`) unless `result.drift` is true. Every other seeded artifact (`projects/progressive-docs`, `projects/*-defaults`, `templates/*`, etc.) receives only a drafted revision (`state: 'drafted'`) and remains invisible to `retrieve`/`resolve` (`guidance.service.ts:211-225`, `sdk/src/guidance/resolver.ts:93-99, 184`) until explicitly released in two steps (`action: 'publish-canary'` then `'promote-stable'`, because `guidance.repository.ts:410` rejects `'promote-stable'` unless `canaryRevisionId === revisionId`) via `POST /v1/organizations/:organizationId/guidance-admin/:slug/releases` (`guidance.routes.ts:60`, `guidance.controller.ts:147, 177-193`, `guidance.service.ts:932-965`, `client.guidance.admin.release` at `sdk/src/resources/guidance.ts:324-344`), requiring `guidance.publish` on both service scope and verified operator.

**Covering tests:**
- `sdk/src/guidance/seed-cards.test.ts`
- `sdk/src/guidance/contracts.test.ts`
- `sdk/src/guidance/resolver.test.ts`
- `sdk/src/guidance/delivery.test.ts`
- `sdk/src/guidance/cards.test.ts`
- `sdk/src/resources/guidance.test.ts`
- `apps/api/src/modules/guidance/guidance.service.test.ts`
- `apps/api/src/modules/guidance/guidance.integration.test.ts`
- `apps/api/src/modules/guidance/guidance.permissions.test.ts`
- `apps/api/src/modules/guidance/guidance.repository.test.ts`
- `apps/api/src/modules/guidance/guidance.deliver.test.ts`
- `apps/api/src/modules/plans/plans.completeness.test.ts`
- `mcp/src/vocabulary-instructions.test.ts`
- `mcp/src/guidance-tools.test.ts`

**Notes / surprises / unconfirmed:**
- **`docs-loop` missing from `TRIGGER_CARDS`:** `projects/cards/docs-loop` is auto-released by `syncSeed()`, **but** is absent from `GUIDANCE_CARD_SLUGS` / `TRIGGER_CARDS` (`sdk/src/guidance/delivery.ts:8-38`), so `POST /guidance/cards/deliver` never delivers it on triggers — it relies on `guidance_resolve`.
- No CLI command or Next.js Maintain/Admin UI call to `POST .../guidance-admin/:slug/releases` exists for releasing non-card seeds.

---

## P9 — PROJ adoption prerequisites (PD Brief 17)

## 21. Status of each "Confirm first" item in `plans/progressive-documentation-standard/briefs/17-proj-first-map-and-clean-up.md`

**Files & lines:**
- `plans/progressive-documentation-standard/briefs/17-proj-first-map-and-clean-up.md:19-22,33-37`
- Archive path check: `sdk/src/types/docs.ts:466-498` (`docsApplyPatchInputSchema`), `apps/api/src/modules/docs/docs.apply.ts:307`, `docs.apply.repository.ts:61-259`, `docs.routes.ts:12-61`, `docs.teamspaces.routes.ts:389`, `docs.reads.repository.ts:25`, `src/features/docs/docs-page-view.ts:136,265`, `src/app/(app)/projects/[projectId]/docs/maintain/{page.tsx,pages/[...key]/page.tsx,entities/[entityRef]/page.tsx,_lib/coverage-actions.ts}`, `src/features/docs/components/docs-page-actions.tsx`
- `software_structural_seed`: `apps/api/src/modules/software/software.seed.ts:31-50,159,181-335`, `sdk/src/docs-templates.ts:84-100` (`SOFTWARE_CONTAINER_SHAPE`), `sdk/src/types/software.ts:509-510`
- `integration.json`: `apps/api/openapi/integration.json` (`74557` bytes, `2572` lines), `apps/api/package.json:17` (`openapi:export`)
- Error registry collector: `mcp/src/docs-collectors.ts:75-179,1364-1373,1391-1435`, `apps/api/src/http/errors.ts:4`, `sdk/src/software-detection.ts:96-100`
- TypeDoc & MCP collectors: `mcp/src/docs-collectors.ts:327-340,391,808-1068,1349-1352,1359-1362,1396-1397`, `apps/api/src/modules/docs/docs.collectors.ts:211-266,323-560`, `docs.generators.ts:23-141`, `mcp/package.json:21`, `mcp/src/scripts/export-tool-registry.ts:24-67`, `package.json`, `sdk/package.json`

**Current behaviour:**
1. **Archive path (`briefs/17-...:19`) — Missing / gap:** Neither `POST .../docs/pages/patch` nor Maintain UI supports archiving a Docs page (`lifecycle: 'archived'`). `docsApplyPatchInputSchema` (`sdk/src/types/docs.ts:466-498`) accepts no `lifecycle` field; `docs.apply.ts:307` hardcodes `lifecycle: 'active'` on creation; `docs.apply.repository.ts:61-259` never updates `page.lifecycle`; `docs.routes.ts:12-61` has no page archive route (only `/:teamspaceId/archive` in `docs.teamspaces.routes.ts:389`); and Maintain UI (`docs/maintain/page.tsx`, `pages/[...key]/page.tsx`, `entities/[entityRef]/page.tsx`, `_lib/coverage-actions.ts`, `docs-page-actions.tsx`) has no archive action. Reader code handles `lifecycle === 'archived'` (`docs.reads.repository.ts:25`, `docs-page-view.ts:136, 265`), and tests set it directly via Prisma (`docs.reader-policy.integration.test.ts:529-532`).
2. **`software_structural_seed` (`briefs/17-...:20`, `software.seed.ts:31-50, 181-335`):** When `input.application.key` already exists, if `application.kind !== 'application'` it returns `projects/software-entity-conflict` (`227-234`); if `application.kind === 'application'` it reuses the row untouched and assigns `parentEntityId: application.id` to newly created root stubs (`182-187, 272`). If a root has `rootKind === 'app' && applicationPath !== undefined && locator === applicationPath` (`isAnchor`, `246-252`), it reuses `application` (in `existing`) and binds the path directly to it. Default `kind`/`profile` per `rootKind` (`ROOT_CONTAINER_TYPES` `31-40` + `SOFTWARE_CONTAINER_SHAPE` in `sdk/src/docs-templates.ts:84-100`, overridable by `root.kind`/`root.profile` in `sdk/src/types/software.ts:509-510`): `app` -> `application` (`product-feature`), `package`/`sdk` -> `package` (`sdk-library`), `service`/`api` -> `service` (`http-api`).
3. **`integration.json` (`briefs/17-...:21`):** `apps/api/openapi/integration.json` exists in this workspace (`74557` bytes, `2572` lines, `"openapi": "3.1.0"`, `"title": "876 Projects Integration API"`), generated by `pnpm --filter @876/projects-api run openapi:export` (`apps/api/package.json:17`) from `buildIntegrationOpenApi()`.
4. **`876-error-registry` collector path (`briefs/17-...:22`):** `collectErrorRegistry` (`mcp/src/docs-collectors.ts:75-179, 1364-1373, 1391-1435`) enforces no fixed filename — any safe relative non-`.env` file `<= 1 MB` passed as `path` is parsed as TypeScript AST for an object literal `*ERRORS`/`*ERROR_REGISTRY`/`*errorRegistry` or `"domain/code"` keys (`apps/api/src/http/errors.ts:4` exports `PROJECTS_ERRORS`). In `sdk/src/software-detection.ts:96-100`, `contractEntryDetector` auto-detects `/(?:^|\/)(?:errors|error-registry)\.ts$/` and `packages/core/src/lib/errors/<name>.ts` as `'876-error-registry'`.
5. **TypeDoc and MCP tool collectors:**
   - `typedoc` (`mcp/src/docs-collectors.ts:391, 808-1068, 1349-1352, 1396`): reads JSON `<= 8 MB` (`8388608` bytes), fallback path `'typedoc.json'`, **strictly requires** TypeDoc schema/version major `'2'` (`TYPEDOC_EXPECTED_MAJOR = '2'`), extracts up to `200` resources (`200` attributes, `100` methods, `100` params), and populates generator-owned `fields` sections on `sdk-resource`/`sdk-method` pages via `refreshGeneratedTypedoc` (`docs.collectors.ts:211-266`, `docs.generators.ts:23-141`).
   - `mcp-tools` (`mcp/src/docs-collectors.ts:327-340, 1359-1362, 1397`): reads JSON `<= 8 MB` matching `mcpRegistrySnapshotSchema`, generated by `pnpm --filter @876/projects-mcp run tools:export` (`mcp/package.json:21` -> `mcp/src/scripts/export-tool-registry.ts:24-67`), and updates the `mcp-tool-registry` generated section (`api/mcp-tools`) via `docs.collectors.ts:323-560`.

**Covering tests:**
- `apps/api/src/modules/docs/__tests__/docs.reader-policy.integration.test.ts`
- `apps/api/src/modules/software/software.seed.test.ts`
- `apps/api/src/modules/software/software.routes.test.ts`
- `mcp/src/software-tools.test.ts`
- `apps/api/src/modules/integration/__tests__/integration.openapi.test.ts`
- `mcp/src/docs-collectors.test.ts`
- `mcp/src/docs-collector-tools.test.ts`
- `sdk/src/types/docs-collectors.test.ts`
- `sdk/src/doc-generators.test.ts`
- `sdk/src/software-detection.test.ts`
- `apps/api/src/modules/docs/__tests__/docs.collectors.test.ts`
- `apps/api/src/modules/docs/__tests__/docs.generators.test.ts`

**Notes / surprises / unconfirmed:**
- **Contradiction vs Brief 17 steps 2 (`:33-37`):** `software_structural_seed` generates root keys via `seedKey()` (`software.seed.ts:44-50, 159, 259`) as `seed-${rootKind}-${locator}` (e.g., `seed-app-src`), not `projects-web-app` etc.
- **Unconfirmed:** Whether `apps/api/openapi/integration.json` matches `main` or passes `integration.openapi.test.ts:81-94` cleanly right now (`git` and tests were not run).
- **Missing TypeDoc prerequisite:** Neither `typedoc.json`/`sdk/typedoc.json` nor a `typedoc` dependency/script exists in `package.json` or `sdk/package.json`.
- **Missing MCP snapshot on disk:** No checked-in MCP tool registry snapshot JSON exists on disk (must be generated via `tools:export`).

---

## Tests and commands

## 22. Tests and commands

*(Inspected from configs, `package.json`, and file listings only; no tests, typechecks, or builds were executed.)*

### 1. Web reader, shell, reference, components, and route handlers (`src/`, `tests/`)
- **`src/features/docs/` (23 files):**
  - `src/features/docs/docs-catalog.test.ts`
  - `src/features/docs/docs-tree.test.ts`
  - `src/features/docs/docs-units.test.ts`
  - `src/features/docs/components/docs-api-explorer.test.tsx`
  - `src/features/docs/components/docs-catalog-ui.test.tsx`
  - `src/features/docs/components/docs-category-settings.test.tsx`
  - `src/features/docs/components/docs-changes.test.tsx`
  - `src/features/docs/components/docs-data.test.tsx`
  - `src/features/docs/components/docs-feature-links.test.tsx`
  - `src/features/docs/components/docs-hub-data.test.tsx`
  - `src/features/docs/components/docs-mobile.test.tsx`
  - `src/features/docs/components/docs-mode-toggle.test.tsx`
  - `src/features/docs/components/docs-reader.test.tsx`
  - `src/features/docs/components/docs-reference.test.tsx`
  - `src/features/docs/components/docs-shell.test.tsx`
  - `src/features/docs/components/docs-trust-line.test.tsx`
  - `src/features/docs/components/docs-undecided.test.tsx`
  - `src/features/docs/components/docs-units.test.tsx`
  - `src/features/docs/components/docs-why-data.test.tsx`
  - `src/features/docs/components/docs-why-panel.test.tsx`
  - `src/features/docs/components/software-seed-action.test.tsx`
  - `src/features/docs/components/system-map-data.test.tsx`
  - `src/features/docs/components/system-map.test.tsx`
- **`src/features/{projects/docs,software,guidance}/` (7 files):**
  - `src/features/projects/docs/docs-approval.test.tsx`
  - `src/features/projects/docs/maintain-page-detail.test.ts`
  - `src/features/projects/docs/project-docs-readiness.test.tsx`
  - `src/features/software/components/source-review-actions.test.tsx`
  - `src/features/guidance/components/project-rules-section.test.tsx`
  - `src/features/guidance/components/shared-rules-table.test.tsx`
  - `src/features/guidance/line-diff.test.ts`
- **`src/components/ui/components/` (highlighting/code blocks, 2 files):**
  - `src/components/ui/components/markdown.test.tsx`
  - `src/components/ui/components/markdown-code-block.test.tsx`
- **`src/app/` docs & guidance routes (14 files):**
  - `src/app/(app)/docs/page.test.tsx`
  - `src/app/(app)/projects/[projectId]/docs/[...key]/page.test.tsx`
  - `src/app/(app)/projects/[projectId]/docs/maintain/_components/entity-coverage-data.test.tsx`
  - `src/app/(app)/projects/[projectId]/docs/maintain/_components/entity-coverage.test.tsx`
  - `src/app/(app)/projects/[projectId]/docs/maintain/_lib/coverage-actions.test.ts`
  - `src/app/(app)/projects/[projectId]/docs/maintain/pages/[...key]/page.test.tsx`
  - `src/app/(app)/projects/[projectId]/docs/products/[productKey]/page.test.tsx`
  - `src/app/(app)/projects/[projectId]/docs/products/[productKey]/[setKey]/page.test.tsx`
  - `src/app/(app)/projects/[projectId]/docs/sets/[setKey]/page.test.tsx`
  - `src/app/api/projects/[projectId]/docs/approve/route.test.ts`
  - `src/app/api/projects/[projectId]/docs/markdown/[...key]/route.test.ts`
  - `src/app/api/projects/[projectId]/docs/project-config/route.test.ts`
  - `src/app/api/projects/[projectId]/docs/undecided/[itemId]/propose/route.test.ts`
  - `src/app/api/guidance/route.test.ts`
- **Commands & Vitest config:**
  - `pnpm test` (`package.json:16`, runs `scripts/heavy.mjs` wrapping `pnpm test:web`) or `pnpm test:web` (`package.json:34` -> `vitest run --config vitest.config.ts`).
  - `vitest.config.ts:1-36`: `jsdom` environment, `include: ['src/**/*.{test,spec}.{ts,tsx}']`, `exclude: ['src/**/*.browser.test.tsx', 'apps/api/**']`.
- **Browser / Playwright status:**
  - **No `playwright.config.*`, no Playwright script in `package.json`, and no Playwright or Vitest-browser test covering Docs exists.**
  - `@playwright/test` (`package.json:147`) is only imported by `tests/ui/projects/public.spec.ts` (public `/` and `/no-access` boundary) and `scripts/verify-self-hosted.mjs:182`.
  - Existing Vitest browser configs (`@vitest/browser-playwright`, headless Chromium/WebKit) cover non-docs areas only: `vitest.issues-browser.config.ts` (`pnpm test:issues-browser`), `runtime.browser.config.ts`, `spikes/vitest.browser.config.ts` (`pnpm test:spikes:browser`), and `verification/{live,content-surfaces,design-specimen,posts,portal-posts,visual-plans}.browser.config.ts`.

### 2. `apps/api` (docs catalog, contracts, software, guidance, integration OpenAPI)
- **`apps/api/src/modules/docs/__tests__/` (36 files):**
  - `apps/api/src/modules/docs/__tests__/docs-team-authorization.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.apply.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.approval-detail.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.approval.routes.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.brief.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.catalog.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.changes.repository.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.changes.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.collectors.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.content-contracts.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.coverage.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.gaps.routes.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.gaps.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.generators.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.init.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.known.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.merge.repository.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.merge.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.migration.integration.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.persistence.integration.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.reader-policy.integration.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.reads.repository.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.reads.routes.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.reads.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.reconcile.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.report-draft.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.revisions.repository.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.revisions.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.undecided.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.unit-entity.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.unit-publication.repository.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.units.integration.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.units.repository.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.units.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.why.routes.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.why.test.ts`
- **Related API tests (27 files):**
  - `apps/api/src/modules/software/{software.binding-identity,software-binding-moves.integration,software.change-tour,software.obligation.integration,software.reconcile,software.routes,software.seed,software.service}.test.ts` (8)
  - `apps/api/src/modules/software/__tests__/{software-relations.integration,software-relations.repository,software-relations,software.system-map}.test.ts` (4)
  - `apps/api/src/modules/guidance/guidance.{deliver,instruction-archive,integration,model-guidance,permissions,repository,service,sync}.test.ts` (8)
  - `apps/api/src/modules/integration/__tests__/integration.{guard,internal-routes,openapi,routes,service,snapshot}.test.ts` (6)
  - `apps/api/src/modules/plans/plans.completeness.test.ts` (1)
- **Commands & Vitest configs:**
  - Unit/mocked suite: `pnpm test:api` (`package.json:35`) or `pnpm --filter @876/projects-api test` (`apps/api/package.json:11` -> `vitest run --config vitest.config.ts`). `apps/api/vitest.config.ts:1-39` uses `node` environment, `include: ['src/**/*.{test,spec}.ts']`, closed-port `PROJECTS_DATABASE_URL: 'postgresql://test:test@127.0.0.1:1/test'`.
  - Docs Postgres DB suite: `pnpm test:api:docs-db` (`package.json:53`) or `pnpm --filter @876/projects-api test:docs-db` (`apps/api/package.json:28` -> `vitest run --config vitest.docs-db.config.ts`). `apps/api/vitest.docs-db.config.ts:1-36` enforces `127.0.0.1:55438/docs_test`, `maxWorkers: 1`, `PROJECTS_DOCS_DB_TESTS: '1'`, running the 4 `docs.*.integration.test.ts` files plus `software-binding-moves.integration.test.ts` and `software-relations.integration.test.ts`.

### 3. `sdk` (docs templates, archetypes, requirements, guidance, generators, software)
- **Files (26):**
  - `sdk/src/{doc-generators,docs-archetypes,docs-classify,docs-readiness,docs-requirements,docs-templates,docs-vocabulary,document-quality,fingerprints,software-detection,software-path,software-source,software-vocabulary}.test.ts` (13)
  - `sdk/src/guidance/{cards,contracts,delivery,paths,resolver,seed-cards}.test.ts` (6)
  - `sdk/src/resources/{docs,guidance,software}.test.ts` (3)
  - `sdk/src/types/{docs,docs-catalog,docs-collectors,guidance}.test.ts` (4)
- **Commands & Vitest configs:**
  - `pnpm --filter @876/projects test` (`sdk/package.json:573` -> `vitest run`; `sdk/vitest.config.ts:1-10` uses `node`, `include: ['src/**/*.test.ts']`, `exclude: ['src/shared/**/*.test.ts']`).
  - Shared subpath tests: root `pnpm test:shared` (`package.json:50` -> `sdk/vitest.shared.config.ts`).

### 4. `mcp` (docs tools, collectors, software, guidance)
- **Files (docs/collector/guidance/software subset, 14 + 1 referenced):**
  - `mcp/src/{docs-collectors,docs-collector-tools,docs-init-tool,docs-unit-tools,software-tools,guidance-tools,guidance-hygiene,live-guidance,card-delivery,vocabulary-instructions,tool-policy,tool-snapshot,handlers.scoped-auth,server}.test.ts` (14)
  - *(Also observed in Q14 search: `mcp/src/notice-appender.test.ts`.)*
- **Commands & Vitest config:**
  - `pnpm --filter @876/projects-mcp test` (`mcp/package.json:25` -> `vitest run`; `mcp/vitest.config.ts:1-30` uses `node`, `include: ['src/**/*.{test,spec}.ts']`, conditions `['projects-source', 'react-server', 'node', 'import']`). No top-level `test:mcp` script exists in root `package.json`.

### 5. `cli` & collectors
- **Collector location surprise:** Docs collectors live in **`mcp/src/docs-collectors.ts`** (tested by `mcp/src/docs-collectors.test.ts` and `mcp/src/docs-collector-tools.test.ts`), not in `cli/src/`.
- **Files (guidance & CLI/integration):**
  - `cli/src/{guidance-archive,guidance-sync}.test.ts` (2)
  - `cli/src/cli.test.ts` (1)
  - `cli/src/integration/{connect,hook-lineage,hook-notices,hook-run.tap,integration,opencode-plugin}.test.ts` (6)
  - Plus the daemon suite in `cli/src/daemon/`.
- **Commands & Vitest config:**
  - `pnpm --filter @876/agent-runtime test` (`cli/package.json:22` -> `vitest run`; `cli/vitest.config.ts:1-17` uses `node`, `include: ['src/**/*.test.ts']`, `EIGHT76_SKIP_MCP_START_PROBE: '1'`, `PROJECTS_DAEMON: 'off'`). No top-level `test:cli` script exists in root `package.json`.

---

## Risks and surprises

Every assumption contradiction and notable architectural gap discovered across Q1–Q22:

1. **Base URL fallback is `'https://api.example.com'`, not `http://localhost:3000` (Q14):** `buildOpenApiCurl` (`src/features/docs/components/docs-reference.tsx:410-414`) uses `document?.servers[0]?.url` and falls back to `'https://api.example.com'`. `localhost:3000` does not appear in docs renderers (only in `.env.development`, `src/app/no-access/page.tsx:3`, `mcp/src/notice-appender.test.ts`, and historical planning docs); any `localhost:3000` curl on authored pages comes verbatim from authored `fields.example`.
2. **Authored `endpoint` schemas & OpenAPI parity gaps (Q14):** Authored `endpoint` `requestBody` and `responses` do not use `PropertyTable` or `SchemaContent` (rendered by `DocsFields` via `<dl>` or `<pre>`, `docs-fields.tsx:347-376`), OpenAPI `DocsReference` lacks `dataScope`/`permissions` fields, `extractFirstResponseExample` (`docs-reference.tsx:377-401`) takes the first response example in object iteration order without prioritizing `2xx`, `DocsCodePanel` hides language tabs when `languages.length <= 1` (`docs-code-panel.tsx:109-143`), and neither `DocsCodePanel` nor `DocsReference` `<pre>`/`SampleBlock` runs `rehype-highlight` (even though `rehype-highlight` `7.0.2` is in `package.json:126` and used by `Markdown`/`DocsSectionBody`).
3. **`DOCS_ARCHETYPES` still wired end-to-end with retired `'Live'` (Q16):** `DOCS_ARCHETYPES` (`sdk/src/docs-archetypes.ts:4-113`) is still exported, persisted (`docs.project-config.ts`), editable in `/docs/maintain` (`DocsCategorySettings`), and read on every menu request (`docs.reads.ts:353, 365`), yet `buildSetMenu` (`docs.catalog.ts:684-693`) only uses `categoryGroups` to sort top-level hand-written Project `'guides'` pages. `'projects-app'` (`docs-archetypes.ts:58`) still lists `'Live'`.
4. **`MenuItem` vs `DocsMenuItem` naming mismatch & unwrapped sidebar titles (Q9, Q3):** `MenuItem` is not exported from `sdk/src/types/docs-catalog.ts` (`docsSetMenuSchema` -> `DocsSetMenu`); `type MenuItem` is private in `apps/api/src/modules/docs/docs.catalog.ts:498`, while the frontend exports `DocsMenuItem` (`src/features/docs/docs-catalog.ts:20`). `DocsSetMenuNav` (`docs-set-menu.tsx:19-82`) never displays `item.summary` or `item.operation` labels and renders `<span className="min-w-0">{item.title}</span>` without truncation/wrapping inside `DocsShell`'s left rail (`docs-shell.tsx:31`), which sets `lg:overflow-y-auto` without `lg:overflow-x-hidden`, causing horizontal scrollbars.
5. **Broken `Basics -> Introduction` and `Basics -> Errors` anchors (Q8):** `basicsGroup` (`docs.catalog.ts:774-803`) links to `#introduction` and `#errors`, but `DocsReference` (`docs-reference.tsx:712-713, 781`) omits `<section id="introduction">` when `infoDescription === null && serverUrls.length === 0` (true for `integration.json`), and its `error-catalog` branch (`570-594`) sets `id={entry.code}` with no `id="errors"` wrapper. Also `DocsShell` (`docs-shell.tsx:20`) chooses `aside ?? toc`, hiding `DocsToc` on desktop whenever a code panel is shown.
6. **Reader leaks verification/readiness/provenance & internal paths without `docs.maintain` checks (Q5):** Only `DocsSources` (`[...key]/page.tsx:206-210`), `DocsModeToggle`, `DocsHomeData` (`Create page`), and `DocsEntityRelations` maintain links check `docs.maintain` (and the `?q=` search branch of `/docs/page.tsx:72-98` omits `DocsModeToggle`). `DocsTrustLine`, `Needs attention`, `Incomplete`, `DocsInferredLabel`, `DocsFeatureLinks` status chips, `BUSINESS_RULE_STATUS`, `openQuestions`, `enforcedAt`, `notEnforced`, `thrownBy`, `entryPoints.source`, `humanizeFieldName`, `DocsReference` `'Inferred'`/`'Not documented yet'`, and `DocsAboutPage` (`DocsWhyPanel`, `TracesToSection`) all render for ordinary readers.
7. **`docsPageMarkdown` summary non-suppression & untested suppression (Q6):** `DocsDetail` (`docs-data.tsx:281-286`) hides `detail.page.summary` when `purpose` exists, but `docsPageMarkdown` (`src/features/docs/docs-markdown.ts:104-110`) does not, set/prev-next/search cards still render `summary`, and no test asserts this suppression.
8. **Unit key format (`<kind>:<container>/<name>`) & unresolved cross-references (Q7):** Keys do not use a literal `"unit:"` prefix; they use `<kind>:<container>/<name>`. Alongside `feature` (`businessRules`, `dependsOn`) and `sdk-resource` (`methods`), generic rendering in `docs-fields.tsx:298-328, 347-382, 474-512` leaks raw unit keys and `entityKey` values across `overview`, `architecture`, `workflow`, `feature.related`, `sdk-method.resource`, `ui-surface.actions`, `runbook.service`, and `quickstart.next`.
9. **Zero human titles in error & MCP registries; zero metadata in `integration.json` (Q10–Q12):**
   - `PROJECTS_ERRORS` (`apps/api/src/http/errors.ts:4-1791`, 418 entries) and 47 scanned error files have **0** `title` fields (and 0 `description` fields in `PROJECTS_ERRORS`).
   - All 223 string-literal `server.registerTool(...)` calls (226 total `registerTool` calls) and 172 `MCP_TOOL_POLICY` entries (`mcp/src/tool-policy.ts:94-512`) have **0** `title` fields; `mcpToolSnapshotSchema` (`z.strictObject`) rejects extra fields; 219 single-string literal descriptions average 162.2 chars (29–714 chars).
   - `apps/api/openapi/integration.json` (22 operations) has **0** `tags`, **0** operation `description`s, **0** `example`/`examples`, no `info.description`, and no `servers`.
10. **Next.js (`src/app/api/**`) vs Express (`apps/api`) `endpoint` equivalence (Q13):** `docsSetForPage` (`sdk/src/docs-templates.ts:1735-1744`), `DOCS_RULES` `'http-route'` (`sdk/src/docs-rules.ts:93-106`), `suggestedKind`, `DOCS_UNIT_ENTITY_SHAPE.endpoint`, `resolveUnitEntity`, and `planDetails` treat Next.js and Express routes identically, placing both into `api-reference`.
11. **Template depth gaps & `compactDocsTemplate` omissions (Q15):** Only `overview`, `feature`, and `ui-surface` define `basic`-level fields (the other 8 inspected templates have 0 `basic` fields), and `compactDocsTemplate()` (`sdk/src/docs-templates.ts:1503-1523`) omits heading skeletons, worked examples, banned-phrase guidance, and word/length limits.
12. **`docs_write` drops `lintPatchSections().warnings` & skips title/summary style lints (Q17–Q18):** `validateBatch` (`docs.unit-publication.repository.ts:155-168`) ignores `.warnings`, and `publishBatch` ignores `apply.data.warnings` (`docs.apply.ts:455`), so `SOFT_PATTERNS`, `thin-section`, and `oversize-section` never reach `docs_write`. `docsUnitInputSchema` (`title` 1–300, `summary` 1–160) performs no style/pattern/placeholder/change-note checks (`applyPatch` re-checks `createPage.summary` only); `HARD_PATTERNS` fails the entire batch (`toolError`), while per-unit `result.errors[]` only handles `owner-not-found`; `SOFT_PATTERNS['delivery-deixis']` and `DOCS_CHANGE_NOTE_PHRASES` duplicate phrase lists; and `project-docs.service.ts`'s `needsRewriting` branch lacks tests.
13. **Requirement detection & entity reuse nuances (Q19):** `ruleFor()` (`sdk/src/docs-requirements.ts:145-168`) returns the first match, yet `resolveDocsRequirements` runs `DOCS_STATE_RULES` independently so a path can yield `>1` requirement; `computeDocsGaps` calls `resolveDocsRequirements` without `owners` (`docs.gaps.ts:293-297`); and `matchesRequirement` (`docs.requirements.ts:39-51`) does not match by `entityId` alone (`docs.units.ts` never passes `entityId` into `evaluateRequirements`).
14. **Guidance seed vs release & `docs-loop` trigger gap (Q20):** `projects/cards/docs-loop` (`sdk/src/guidance/seed.ts:557-569`) is auto-released by `syncSeed()`, but is absent from `GUIDANCE_CARD_SLUGS` / `TRIGGER_CARDS` (`sdk/src/guidance/delivery.ts:8-38`) so `/guidance/cards/deliver` never emits it on triggers. All non-card seeds (`projects/progressive-docs`, `agent-defaults`, `worker-defaults`, `orchestrator-defaults`, `templates/*`) remain `drafted` after `syncSeed()` with no CLI or UI release action.
15. **PD Brief 17 / P9 blockers & set-view product description fallback (Q2, Q21):**
    - **No page archive path:** Neither `POST .../docs/pages/patch` nor Maintain UI can archive a page (`lifecycle: 'archived'`).
    - **`software_structural_seed` keys & boilerplate:** `seedKey()` (`software.seed.ts:44-50, 259`) produces `seed-${rootKind}-${locator}` (not `projects-web-app`), and `software.seed.ts:264` populates child root `summary` with `"Structural seed of the ..."` boilerplate (while `docs-set-view.tsx:39` falls back to `catalog.project.description` when `product?.summary` is `null`).
    - **Missing TypeDoc setup & MCP snapshot on disk:** No `typedoc.json`/`sdk/typedoc.json`, no `typedoc` dependency/script in `package.json` or `sdk/package.json`, and no checked-in MCP snapshot JSON on disk.
16. **Test coverage & collector location gaps (Q1, Q22):** Docs collectors live in `mcp/src/docs-collectors.ts` rather than `cli/src/`; no `page.test.tsx` exists for `/projects/[projectId]/docs/page.tsx`; and **no Playwright config, Playwright script in `package.json`, or Docs browser/Playwright test exists** anywhere in the repository.
