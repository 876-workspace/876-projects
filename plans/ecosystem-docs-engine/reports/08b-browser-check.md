# Phase 8b: browser check of the docs reader and maintainer UI

Verifier: Claude Sonnet medium. Date: 2026-11-19. Branch `feature/ecosystem-docs-engine` at the working tree (uncommitted files of other sessions untouched). No source edited, nothing committed.

Environment: throwaway Postgres 17 container (own port), `prisma migrate deploy` for apps/api, API (`tsx watch`) and web (`next dev --webpack`) with all providers `local`, ports 4130 and 3108, browser `chrome-153` from `/root/.agent-browser` driven through the repo's `@playwright/test` (headless, `--no-sandbox`). Scratch Project `DBC`, org `org_local`, local admin (has `docs.maintain`) and a local reader (same permissions minus `docs.maintain`). No production data or credentials were used. Screenshots are in `/tmp/ede-browser/shots/`.

Seeding: 14 staged pages from `staging/PROJ` (3 guides, 2 reference, 5 internals/operations/config, plus overview/how-to) were published through `POST …/docs/units` (the `docs.write` path) after `docs.init`. The staged files do not satisfy the per-kind headings (DW-11), so each page body was folded under the kind's first allowed heading with `##` demoted to `###`. That is a seeding choice, not a product defect, but it means the "Using it / How it is built" split on these pages is not representative (e.g. a permissions page showed only a collapsed "How it's built").

## Results

| # | Check | Result | Observed |
|---|---|---|---|
| 1 | Sidebar of operations (reference set menu) | PASS | API reference page shows "General" and "Other operations" groups with the other endpoint pages, active item highlighted (`05-ref-scroll-*.png`). The Guides/other set landing pages crash, see D1. |
| 2 | Continuous reference mode | PASS | Window of 3 page sections (target + next two) in one document; "Loading previous section…" placeholder above. |
| 3 | Scroll-spy updates active item | PASS | Scrolling 0 → 9000 px changed the URL and the highlighted menu item from "Execute a Linear-compatible GraphQL operation" to "Manage AI plans and subscriptions". |
| 4 | Sticky code panel | PASS | Right panel stays at top 16 px while scrolling and swaps to the active operation's curl/ts and response (`05-ref-scroll-5.png`). Per-operation selector and curl/ts tabs work. |
| 5 | Attribute child dropdowns | PASS | "More parameters (8)" expands (8 more attributes, 23 → 31 visible) and relabels to "Hide more parameters" (`06-attr-expanded.png`). Enum values render inline. |
| 6 | Using it / How it is built toggle | PASS | Click on "How it's built" adds `?view=built`; "Using it" strips it. |
| 7 | Direct `?view=built` link | PASS | Opening `…/docs/<key>?view=built` loads with "How it's built" pressed, no flash, stays on the same page (`08-direct-built.png`). Earlier, with two pages sharing a title in the same set, the URL was rewritten to the other page's key after load; not reproducible after the duplicates were removed, so treated as an artefact of duplicate data. |
| 8 | Rendered Markdoc page of each layer | PASS with D3 | Guide (`page-connect-a-harness.png`), reference (`page-linear-compatible-graphql.png`, ai-plans), internals (`page-authorization-planes.png`, delivery-lifecycle, plan-workspace), operations (cleanup runbook, vercel runbook, self-hosting config) all render without crash. Notes, steps, endpoint cards, tabs render. One hydration error on the ai-plans page, see D3. |
| 9 | Markdown export | PASS | `GET /api/projects/<id>/docs/markdown/<key>` → 200 `text/markdown`, plain Markdown, no raw `{% %}` tags. "Copy as Markdown" and "View as Markdown" links are on every page. |
| 10 | llms.txt | PASS with note | 200 `text/plain`, directives, per-set links to the Markdown routes. It prints the Project's work description as a `>` blockquote (D5). |
| 11 | Maintainer bulk archive | PASS | Selected 4 pages: "4 selected"; Archive → one POST, 200, banner "Archived 4 pages." with a per-page "Archived" result list; rows leave the list (18 → 14 pages); no confirm for archive (reversible). |
| 12 | Show archived rows | PASS | "Show archived" lists archived rows struck through with "Archived 19/11/2026" and the header reads "18 pages · 3 archived". |
| 13 | Bulk restore | PASS | Restore on 1 archived page → "Restored 1 page." with per-page "Restored" row; Archive is disabled while an archived row is selected. |
| 14 | Bulk delete + confirm dialog | PASS | "Delete 3 pages permanently?" dialog with count, the three titles + keys, warning text, Cancel and Delete permanently. Cancel keeps the selection and deletes nothing; confirm → "Deleted 3 pages permanently." with per-page results; DB shows rows removed (18 → 15). The first click is slow in dev only because the route compiles on first use. |
| 15 | Reader sees no maintainer controls | PASS with D4 | Reader: no "Maintain" link or tab, no "Create page", page has no status dot or Maintain link, HTML has no `reviewState`/`docDepth`/`sourceAnchors`; `POST …/docs/pages/archive` → 403 `auth/forbidden`; `/docs/maintain` redirects away (to `/no-access`, D4). |
| 16 | Narrow width 390 | PASS with D6 | No page-level sideways scroll (`scrollWidth` 390), content stacks, code under each operation, Pages menu collapsed. Header row is cramped (D6). |
| 17 | Dark theme | PASS | `dark` class, body `rgb(20,20,22)`, panels, code and menu contrast correct (`31-dark.png`). |
| 18 | Run `tests/ui/docs/stripe-docs.spec.ts` | NOT RUN | See below. |

## Defects

### D1 — High: every doc set page crashes in the reader
`src/features/docs/components/docs-set-view.tsx:11` imports `docsMenuLabel` from `./docs-set-menu.js`, which is a `'use client'` module (`docs-set-menu.tsx:1`; the function is at `:27`). `docs-set-view.tsx:84` calls it from a server component. Result for `/projects/<id>/docs/sets/<overview|get-started|guides|knowledge-base|configuration|api-reference>`: "Something went wrong — Attempted to call docsMenuLabel() from the server but docsMenuLabel is on the client". Every set landing page, and the links from the docs home, are dead.
Fix: move `docsMenuLabel` into `src/features/docs/docs-catalog.ts` (non-client, already imported by both files), import it from there in `docs-set-view.tsx:11` and `docs-set-menu.tsx`, and delete the client export. Add a server render test of `docs-set-view` (the existing component tests render it as a client tree, which hides this).

### D2 — High: after any `docs.write`, project config and the Guides set return 400
`apps/api/src/modules/docs/docs.units.repository.ts:245` stores `observation: source` (`{key, vcs, trust, rootPath, worktree, observedAt}`) in `projects_project_sources`. `apps/api/src/modules/software/software.sources.ts:31` (`projectCapabilities`) parses every source with `projectSourceObservationSchema` (`sdk/src/types/docs-progressive.ts:139`), which requires `kind`, `packageIdentity`, `manifests`. The parse throws, so `GET …/docs/project-config` and `GET …/docs/catalog/sets/guides` (which calls `getProjectConfig`, `docs.reads.ts:384`) return `400 projects/invalid-request` for any project that has written pages and no stored project config. The Guides set shows "Docs are unavailable. The request could not be processed." Creating a config row (`PUT …/project-config`) masks it because `docs.project-config.ts:40` then skips `projectCapabilities`.
Fix: make the two shapes agree: either write a valid observation in `docs.units.repository.ts:245` (`kind: 'workspace'`, `packageIdentity`, `manifests: []`, plus the existing fields) or make `software.sources.ts:31` use `safeParse` and skip sources it cannot read. Add a DB test: `docs.write` then `getProjectConfig` on a fresh project.

### D3 — Medium: invalid HTML and hydration error on endpoint pages with enum values
`<li data-markdoc-tag="enum-value">` (with `<div>` children) is rendered inside a `<p>`. In the staged Markdoc (`staging/PROJ/reference/ai-plans-and-subscriptions-api.md:38-45`) the `{% enum-value %}` lines follow the description text with no blank line, so Markdoc parses them as inline children of the paragraph. `src/features/docs/markdoc/components/attribute-tags.tsx:139` only classifies direct `EnumValue` children, so they stay inside the paragraph. Console: "In HTML, <div> cannot be a descendant of <p>… hydration error" on that page.
Fix: in `Attribute` (`attribute-tags.tsx:136-147`), flatten paragraph children before splitting enum values (or render the enum list from the Markdoc tree), and wrap enum values in a `<ul>`. Also make `sdk/src/docs-markdoc/validate.ts` reject an `enum-value` that is not a block child of `attribute`, so the writer is told at write time to put a blank line before the first one. The Phase 7 staged pages use this pattern widely and need the same blank line.

### D4 — Low: reader opening `/docs/maintain` is sent to "Projects access unavailable"
`src/lib/auth/require-projects-context.ts:57-60` redirects a missing `docs.maintain` permission to `/no-access`, whose text says "This organization does not currently allow this account to use 876 Projects", which is wrong for a member who can read docs. `src/app/(app)/projects/[projectId]/docs/maintain/page.tsx:56` uses it.
Fix: in that page, check `canAccess(access, 'docs.maintain')` and `redirect` (or `notFound()`) to `/projects/<id>/docs` instead of using the `permission` requirement.

### D5 — Low (confirm intent): llms.txt prints the Project work description
`src/features/docs/docs-llms-txt.ts:306-307` adds `> <catalog.project.description>`. D03 says the Docs landing must not show the work description (`tests/ui/docs/fixtures.ts`, `DOCS_E2E_PROJECT_DESCRIPTION`). The scratch Project's description appeared at the top of llms.txt. If D03 covers the whole docs surface, drop that block or use a docs-specific summary.

### D6 — Low: reader header cramped at 390 px
At 390 px the search box collapses to a ~40 px stub ("S") and the "Maintain" link wraps under it (`30-narrow-390.png`). Fix in the docs reader header layout (`src/features/docs/components/docs-reader-header.tsx` / `DocsSearchForm` in `docs-shell.tsx`): let the search field take its own full-width row below 640 px.

### Data-state note (not a code defect)
Pages written by `docs.write` are invisible to readers until the owning Software entity has `docDepth` `outline`/`documented` and `reviewState` `accepted` (`docs.reads.repository.ts:35-45`). `docs.init` and the unit write create entities as `stub`/`proposed`, so a fresh project shows "No documentation yet" after a successful publish. I set the four scratch entities to `documented`/`accepted` by SQL. If that is the intended review gate, the `docs.write` result should say the pages are held back, not only "draft".

## Not checked, and why

- `tests/ui/docs/stripe-docs.spec.ts`: not run. It belongs to the earlier stripe-style-documentation plan and needs fixtures F1–F4, whose stored shapes (including the F1 title the write checks refuse) can only be loaded by direct DB inserts, plus reader and maintainer storage states and `DOCS_E2E_*` variables. I seeded a different, write-path content set instead and ran the equivalent checks by hand with a reader and a maintainer session. The spec's width matrix (1440 to 768) was not run; only 1440 and 390.
- Layer toggle contents for the real Phase 7 layer split: the seeded pages are folded under one heading each, so the Guides/Internals/Operations tabs could not be compared against real staged structure.
- The "2 Issues" Next dev overlay on reference pages is the D3 hydration error (dev only).
- Light/dark checked once, on one page; 768, 1024 and 1280 not checked.

## Cleanup

Servers stopped, scratch container removed, `/tmp/ede-browser` secrets, logs, storage and scripts removed (screenshots kept in `/tmp/ede-browser/shots/`), `fleet-reap` run. No process left running.
