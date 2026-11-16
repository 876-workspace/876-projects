# Phase 10 report: verification

2026-11-16 · worker (Claude Opus) · Brief `briefs/10-verification.md`. Nothing committed. Run `imprun_81e630ef23cb438ea4134ab3491b3a7e` has no Phase 10 Brief in 876 (`briefs_list` returns Phases 1, 3, 5 and 7 only), so this file stands in for `execution_report_submit` and `session_end`.

## Summary

**The browser half of this phase could not run on this host.**

- **No Chromium:** there is no Playwright browser here (`~/.cache/ms-playwright` is absent; there is no `chromium` or `google-chrome`). The second server (`2.29.17.221`) has none either.
- **No install allowed:** worker rule 4 forbids installs, and this Brief does not name one.
- **What is missing as a result:** no screenshots were taken at any width or theme, and no before-and-after pairs exist. The four original screenshots are not in the repository either; they exist only as the descriptions in `fixtures/screenshot-fixtures.md`.

**What I did instead:**

1. **Scoped suites.** Every suite the Brief names was run. All pass, except the docs Postgres suite, which fails because its scratch database has an old schema (an environment problem, below).
2. **Rows checked by tests with fixtures.** Each matrix row is checked against the real functions and components, with fixtures F1–F4 at the API, SDK and React levels. I added three acceptance test files for rows that had no direct test.
3. **Playwright specs, ready to run.** One spec per matrix row, plus a screenshot pass for 4 pages × 5 widths × 2 themes. That is 52 tests. They load (`--list`) and skip cleanly until `DOCS_E2E_*` points at an app loaded with fixtures.

**Results:**

- **One new defect:** the phone "On this page" list differs from the desktop table of contents.
- **One open contradiction** between the plan and D05: `enforcedAt` and permission keys in the reader's JSON.
- **Browser-only rows:** five rows can only be shown in a browser and were not run.

## Files changed (all test files)

- `tests/ui/docs/fixtures.ts`: the fixture loader. It holds the stored shapes of F1, F2 and F3, F4's before and expected menu, the reader-forbidden text and JSON keys, the widths and themes, and the `DOCS_E2E_*` environment.
- `tests/ui/docs/stripe-docs.spec.ts`: the Playwright specs, one per matrix row, and the screenshot pass. Screenshots are saved to `plans/stripe-style-documentation/reports/screenshots/after-<page>-<width>-<theme>.png`.
- `tests/ui/docs/playwright.config.ts`: Chromium, `trace: 'off'`, `deviceScaleFactor: 1`, one worker.
- `sdk/src/docs-acceptance.test.ts`: a changed `permissions.ts` owes a permissions page, at the default depth and at `basic`.
- `apps/api/src/modules/docs/__tests__/docs.acceptance.test.ts`: F1 written with a bad title, a path in `purpose` and a live key. All three refusals arrive at once, each with a message and a fix hint.
- `src/features/docs/components/docs-acceptance.test.tsx`: on F3 as a reader receives it, the phone table of contents must match the desktop one. **It fails on purpose** (defect 1).

## Acceptance matrix

"Unit" means a test with fixtures through the real code, run in this session. "Browser" means the Playwright spec, which was not run.

| Case | Result | Evidence |
| ---- | ------ | -------- |
| Open Docs from the Project tabs | **Pass (by inspection), browser not run** | `docs/page.tsx` keeps `ProjectBreadcrumb` and `ProjectTabs` and never reads `project.description`. `docs-catalog-ui.test.tsx` checks "no counts and no Project description (D03)". No route test exists for `docs/page.tsx` |
| Open API reference | **Pass (unit), browser not run** | `[...key]/page.test.tsx` "reads in reader mode: one header with the set switcher, no Project frame…" and "uses three panes for a reference set"; `docs-catalog-ui.test.tsx` "reads in reader mode…three panes (D03)" |
| Fleet fixture F1 | **Pass (unit)** | `docs.catalog.test.ts` "places the fleet route in For maintainers › Web app routes, never the API reference (F1)". The label is "Retrieve the delivery fleet", D06's computed form (Phase 3 deviation). `docs-reference-article.test.tsx` checks that the route shows in the method line and the code panel, with no Zod text |
| OIDC fixture F2 | **Pass (unit)** | `docs.catalog.test.ts` "one item per operation… (F2)" gives anchors `op-get-v1-auth-methods`, `op-post-v1-auth-oidc-begin` and `op-post-v1-auth-oidc-complete`. `docs-reference-article.test.tsx` "anchors each operation… (F2)". The two OIDC items land in Other operations, flagged, because no label rule produces "Start an OIDC sign-in" |
| Generated OpenAPI operation | **Pass (unit), partly** | `docs.catalog.test.ts` "computes the five standard labels before the OpenAPI summary…" and "one item per operation of a generated openapi page"; `docs-reference.test.tsx` covers the curl and the response example. "Under its tag" cannot be observed on real data: `integration.json` has no `tags` (Phase 0) |
| Long label at 280 px | **Browser not run** | Only the CSS classes are asserted (`line-clamp-2`, `overflow-x-hidden`, `title`) in `docs-catalog-ui.test.tsx`. The spec measures lines, clipping and `scrollWidth` |
| MCP tools | **Pass (unit), browser not run** | `docs.catalog.test.ts` "keeps a stored audience and an MCP transport page out of the API reference" and "labels MCP tools and errors in words and keeps the raw name as the anchor" |
| Reader without `docs.maintain` | **Fail as written; conforms to D05** | `docs.reads.routes.test.ts` "sends a reader no maintainer field and no readiness, approval, evidence or open-question value" passes, and so do `docs-reader.test.tsx` "shows a reader no trust, status, evidence…" and "How it's built" being a closed `<details>`. **But a reader's page JSON still carries `enforcedAt`, and the endpoint's `permissions` keys**, because D05 puts them in the `detail` tier ("How it's built… for everyone"). The row requires them gone from both HTML and JSON. Phase 2 reported this contradiction; it is not resolved |
| Maintainer | **Pass (unit), browser not run** | `docs-reader.test.tsx` "renders the business-rule fixture… (canMaintain)" (same article plus the dot); `[...key]/page.test.tsx` "shows Maintain in the header only to maintainers (D04)". The dot's `title` tooltip comes from `docs-trust-line.tsx` |
| Deprecated page | **Pass (unit)** | `docs-reader.test.tsx` "shows everyone a neutral Deprecated notice" |
| Code example without a documented response | **Pass (unit)** | `docs-reference-article.test.tsx` "says \"No example response yet\" with the documented status codes…" |
| Local example | **Pass (unit)** | `docs-reference-article.test.tsx` "shows a localhost example only when it is labelled Local development" and "never shows localhost…" |
| Stub, empty field, `{}` or "See fields" | **Pass (unit)** | `docs-reader.test.tsx` "hides stubs, placeholder-only pages…", "renders no empty sections…" and "renders only the field when the prose is a placeholder" |
| Old URL, anchor, Copy as Markdown | **Pass (unit), browser not run** | Routes are unchanged (Phase 1). `markdown/[...key]/route.test.ts` (3 tests); `docs-reference-article.test.tsx` "keeps the lede and the superseded prose in Copy as Markdown" |
| 390 px | **Fail (defect 1); the rest browser not run** | `docs-mobile.test.tsx` and `docs-shell.test.tsx` "collapses navigation into a disclosure on narrow viewports". The phone "On this page" list does not match the reader article (below). There is no browser measurement of page-level `scrollWidth` |
| `docs_write` with a bad title, a path in `purpose`, a secret | **Pass (unit)** | New `docs.acceptance.test.ts`: DW-06e on `title`, DW-08 on `purpose`, DW-02 on `Examples`, all `error`, each with a message and fix hint. `docs.units.repository.test.ts` "refuses a unit with an error and still stores the other units in the batch". `mcp/src/docs-unit-tools.test.ts` checks the `Fix:` lines in the tool result |
| Changed `permissions.ts` at default depth | **Pass (unit)** | New `sdk/src/docs-acceptance.test.ts`: `apps/api/src/modules/teams/permissions.ts` and `src/lib/auth/permissions.ts` owe `permissions` at the default depth (`standard`) and at `basic` |
| Existing PROJ pages unchanged | **Not run (needs live data, which tests may not read)** | Indirect evidence: the branch adds no migration (`git diff 9e142c0a..HEAD -- prisma` is empty) and changes only read paths, checks and rendering. The orchestrator should compare revision counts before and after the Phase 11 deploy |

## Defects found

1. **The phone "On this page" list includes How it's built.** On F3 as a reader receives it, `DocsMobileSections` lists `in-plain-words, rule, when-it-applies, cases-and-outcomes, what-can-go-wrong, how-it-s-built`. The desktop list (`docsTieredTocEntries`) has no `how-it-s-built`, and that anchor exists only inside the closed How it's built `<details>`.
   - Failing assertions in `src/features/docs/components/docs-acceptance.test.tsx`: `expected [ …, 'how-it-s-built' ] to deeply equal [ … ]` and `expected [ 'how-it-s-built' ] to deeply equal []`.
   - **needs `src/features/docs/components/docs-mobile.tsx`:** use `docsTieredTocEntries` from `../docs-tiers.js` instead of `docsPageTocEntries`. Phase 2 asked for this and Phase 4 left it because of an import cycle; check that `docs-mobile.tsx` → `docs-tiers.ts` → `docs-page-view.ts` has no cycle. Both new tests should pass after the change.
2. **Plan §8 contradicts D05** on `enforcedAt` and permission keys in a reader's JSON and HTML. **needs `plan.md` §8, or `docs.reads.tiers.ts` and the D05 tier table:** decide whether How it's built is for everyone (D05, current code) or for maintainers only (plan §8). Until then the reader row cannot pass as written.

Earlier phases' carried-over notes that still hold, confirmed by reading the code:

- `docs-mobile.tsx` (above).
- Phase 4: no per-Project public API origin, so authored curls use the path alone.
- Phase 4: code panel not syntax-highlighted.
- Phase 3: the OIDC begin and complete items need a `sidebarLabel` to read "Start an OIDC sign-in" and "Complete an OIDC sign-in".

## Checks

| Command | Result | Status |
| ------- | ------ | ------ |
| `cd sdk && pnpm exec vitest run --maxWorkers=2` | 217 files, 2169 tests passed | observed |
| `cd sdk && pnpm exec vitest run --maxWorkers=2 src/docs-acceptance.test.ts` | 4 passed | observed |
| `cd apps/api && pnpm exec vitest run --maxWorkers=2 src/modules/docs src/modules/integration` | 39 files passed, 4 skipped (DB suites); 431 passed, 39 skipped | observed |
| `cd apps/api && pnpm exec vitest run --maxWorkers=2 src/modules/docs/__tests__/docs.acceptance.test.ts` | 4 passed | observed |
| `cd apps/api && pnpm exec vitest run --config vitest.docs-db.config.ts` (docs_test on 127.0.0.1:55438) | 5 files failed, 1 passed; 40 failed, 2 passed. Every failure: "The column `projects_tenants.organization_slug` does not exist in the current database" when the test creates its tenant | observed. The scratch DB schema is behind `main`; this branch adds no migration. Rule 5 forbids applying migrations, so it was not migrated. **Needs the orchestrator to bring `docs_test` up to date and rerun** |
| `cd mcp && pnpm exec vitest run --maxWorkers=2 src/docs-unit-tools.test.ts src/docs-collectors.test.ts src/docs-collector-tools.test.ts src/docs-init-tool.test.ts src/guidance-tools.test.ts src/tool-policy.test.ts src/tool-snapshot.test.ts` | 7 files, 68 passed | observed |
| `pnpm exec vitest run --config vitest.config.ts --maxWorkers=2 src/features/docs src/features/projects/docs "src/app/(app)/docs" "src/app/(app)/projects/[projectId]/docs" "src/app/api/projects/[projectId]/docs" src/components/ui/components/markdown` (before the new web test) | 45 files, 327 passed | observed |
| `pnpm exec vitest run --config vitest.config.ts --maxWorkers=2 src/features/docs/components/docs-acceptance.test.tsx` | 2 failed (defect 1) | observed |
| `cd mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` | 3 errors, all in files this branch does not touch: `src/format.test.ts:586` and `src/handlers.delivery.test.ts:326` (missing `subjectType` and `subjectId` on a verification fixture), and `src/handlers.delivery.test.ts:1614` (`docsTier1Gate`) | observed; not from this branch |
| Web, API and SDK `tsc` | — | could not run here (out of memory on this 7 GB host) |
| `pnpm exec playwright test -c tests/ui/docs/playwright.config.ts --list` | 52 tests listed | observed |
| `pnpm exec playwright test -c tests/ui/docs/playwright.config.ts --trace off` | 52 skipped (no `DOCS_E2E_*`) | observed. The real run could not happen here: no Chromium |
| `pnpm exec eslint` and `prettier --write` on the six new files | clean, formatted | observed |
| Screenshots at 1440/1280/1024/768/390 in light and dark; before-and-after pairs | — | could not run here (no browser; originals not in the repo) |

## How to finish the browser half

1. **Install Chromium** where it is allowed: `pnpm exec playwright install chromium`. This needs the orchestrator's go, under rule 4.
2. **Start the app and the API** in local identity mode (`IDENTITY_PROVIDER=local`) against a scratch database. Set both `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` to the scratch database, and check `prisma migrate status` before migrating it.
3. **Insert F1–F3** from `tests/ui/docs/fixtures.ts` as published pages in a throwaway Project. Insert them directly: `docs_write` now refuses F1's title, which is the point.
4. **Create two members,** one with `docs.maintain` and one without, and save their storage states.
5. **Run the specs:** `DOCS_E2E_BASE_URL=… DOCS_E2E_PROJECT_ID=… DOCS_E2E_READER_STATE=… DOCS_E2E_MAINTAINER_STATE=… [DOCS_E2E_API_DOCS_URL=… DOCS_E2E_READER_TOKEN=…] pnpm exec playwright test -c tests/ui/docs/playwright.config.ts --trace off`.

The direct JSON assertion reads `<DOCS_E2E_API_DOCS_URL>/pages/by-key?key=…` (`/v1/organizations/<org>/projects/<project>/docs`) with the reader's bearer token, as in `docs.reads.routes.test.ts`. It has never been called live. The page's own JSON responses are always checked.

## Deviations

- **Unit tests stand in for the browser.** The browser rows were checked through unit and route tests, because no browser exists here.
- **Acceptance tests outside the e2e folder.** The three acceptance tests sit beside their packages' tests, not in the e2e folder. They are test files only, and each covers a row no existing test covered.
- **A test is left failing on purpose.** `docs-acceptance.test.tsx` documents defect 1, so the web docs suite now has 2 failing tests until `docs-mobile.tsx` is fixed.

## Left

- The browser run, the screenshots and the before-and-after pairs (see above).
- The docs Postgres suite, after `docs_test` is migrated.
- The decision on defect 2.
- The fix for defect 1.
- Checking the live PROJ revision counts at deploy.

## Browser results

2026-11-16 · worker (Claude Opus), browser half of Phase 10. Nothing committed. The edits are limited to `tests/ui/docs/*` and `reports/screenshots/`.

### Setup (all on this host, all removed afterwards)

- **Database:** I created the scratch database `docs_e2e_test` on the test container `127.0.0.1:55438` and ran `prisma migrate deploy` against it, with both `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` set to it. All migrations applied. It has been dropped since.
- **API:** `pnpm dev:api` in local mode (`IDENTITY_PROVIDER=local` and every provider local) on `:45491`. The organization is `org_docs_e2e`.
- **Logins:**
  - **Maintainer:** made with `pnpm local:seed-admin`. Role admin, every manifest permission including `docs.maintain`.
  - **Reader:** a second local user, `member`, with the same permissions minus `docs.maintain`. Inserted directly.
  - **Saved logins:** both signed in through the real `/login` form in Chromium, and the storage states were saved outside the repository.
- **Fixture Project:** "Docs fixtures" (`DOCSFX`), created through the API. Its work description is set to `DOCS_E2E_PROJECT_DESCRIPTION`.
- **Fixture pages:** F1, F2 and F3 were inserted exactly as stored in `tests/ui/docs/fixtures.ts`, as published pages: `projects_docs_pages` rows with a `published_revision_id` and an `authored` `fields` section.
  - **F4's other four menu items** have only titles and badges in `fixtures/screenshot-fixtures.md`, so I gave them minimal endpoint fields: guidance version `GET /v1/organizations/{organizationId}/guidance/version`, extension mounts `POST /internal/extensions/jobs`, the MCP handler `MCP tools/call`, and the router `GET|POST|PATCH|DELETE …/delivery/machines…`. These paths are invented, so the menu labels they produce ("Delivery machines" ×3, "List all delivery machines") show how the label rules behave on invented data. They are not findings.
- **Web:** `next dev --webpack --port 3008` with `NODE_OPTIONS=--max-old-space-size=2048`.
- **Browser:** `pnpm exec playwright install --only-shell chromium` (Playwright 1.62.1), one worker, `--trace off`.
- **Host limits:** Next restarted itself at its heap limit 11 times. It crashed twice with a V8 out-of-memory error, and the kernel OOM killer twice killed the headless Chromium. Every failure that came from this is marked "environment" below and was rerun.

### Spec fixes (test files only)

The specs had never run in a browser. In a real page, five selectors were wrong:

1. **`open()` helper:** `page.goto` now retries when the dev server restarts (`ERR_EMPTY_RESPONSE`, `ERR_CONNECTION_REFUSED`).
2. **Code panel:** it renders twice, inline below `xl` and in the right column at `xl` (`docs-data.tsx`), so `docs-code-request` and `docs-code-response` now match only the visible copy.
3. **No Project frame:** the check matched `/Project/`, which hits the app sidebar ("Projects navigation"). It now asserts there is no `Breadcrumb` nav and no `Detail sections` tab strip.
4. **Opening Docs:** the test clicked the first "Docs" link, which is the sidebar's global Docs. It now clicks the Docs tab in the Project tab strip and checks that the work description is absent.
5. **Collapsed sections and F2 anchors:**
   - `docs-how-its-built` does not exist. The test now checks the `<details>` whose summary is "How it's built" or "About this page".
   - F2 anchor links are counted inside the pages menu only.
6. **Soft assertions:** the access, F1, F2 and anchor tests now use `expect.soft`, so every assertion reports instead of stopping at the first.
7. **`fixtures.ts`:** adds `DOCS_E2E_PROJECT_DESCRIPTION`.

### Checks

| Command | Result | Status |
| ------- | ------ | ------ |
| `pnpm exec playwright install --only-shell chromium` | headless shell installed (267 MB) | observed; cache deleted afterwards |
| `pnpm exec prisma migrate deploy` (scratch `docs_e2e_test`) | all migrations applied | observed |
| `pnpm exec playwright test -c tests/ui/docs/playwright.config.ts --trace off --timeout=240000` (run 1, original specs) | 41 passed, 11 failed | observed; it exposed the selector errors above |
| same, run 4 (fixed specs, full) | 45 passed, 7 failed | observed. This is the run the results below come from |
| same, `-g "Open Docs from\|Open API reference"` (runs 5 and 6, after the dev server restarted) | Open API reference passed. Open Docs failed twice: the server was down or restarting (`ERR_CONNECTION_REFUSED`, `chrome-error://`) | observed |
| `pnpm exec playwright test … --list` | 52 tests | observed |
| `pnpm exec prettier --write tests/ui/docs/*.ts`, `pnpm exec eslint tests/ui/docs` | clean | observed |

### Acceptance rows in the browser

Widths 1440, 1280, 1024, 768 and 390, light and dark. All 40 screenshot tests passed in run 4: each page loaded with no page-level sideways scroll. The files are `reports/screenshots/after-<page>-<width>-<theme>.png`.

| Case | Browser result | Evidence |
| ---- | -------------- | -------- |
| Open Docs from the Project tabs | **Partly observed** | Run 4: the Docs tab in the Project tab strip leads to `/projects/<id>/docs`, and the tab strip and h1 are visible. The work-description check never completed: the selector was wrong in run 4, and the dev server was down in runs 5 and 6. Not observed |
| Open API reference | **Pass** | Run 5: one `header`, "Docs location" nav, `Doc set:` switcher, no `Breadcrumb` nav and no Project tab strip. The fleet page shows the code panel |
| F4 menu | **Pass** | Run 4: no API/AUTH/INTERNAL/MCP/ORGANIZATIONS group titles, no method badges, "Retrieve the guidance version" present, `GET /api/delivery/fleet` absent from API reference (`after-api-reference-*.png`) |
| Fleet fixture F1 | **Fail** | It is placed correctly: For maintainers › Web app routes › "Retrieve the delivery fleet". The code panel shows `/api/delivery/fleet` with no `localhost`. **But the reader article shows `z.strictObject(…)` and `module:delivery`** (the Request prose and the permissions list). See `after-fleet-1440-light.png`. **needs `src/features/docs/docs-tiers.ts` (reader tier of endpoint pages): keep code-level schema text and raw permission keys (`module:`, `permission:`, `feature:`) out of the reader article, or move them into How it's built, as plan §8 F1 expects ("no Zod or paths in the reader tier")** |
| OIDC fixture F2 | **Fail** | The menu has three items with the right anchors (Sign-in › "List all auth methods", and Other operations › "Auth oidc begin" and "Auth oidc complete"). **But the page renders "No documentation yet"**, so none of the three `id`s exist and the links lead to an empty page. See `after-sign-in-*.png`. The cause: `isDocsPageHidden` counts only blocks, extras and examples, never the endpoint lede where `operations` render, and returns `true` for any unit page without them. **needs `src/features/docs/docs-page-view.ts`: `isDocsPageHidden` must treat a lede with operations (and the page summary) as content, and the reference article must render one anchored heading per operation (`op-…`).** The OIDC labels still need a `sidebarLabel` (Phase 3 note) |
| Long label at 280 px | **Pass** | Every label is at most two lines, there is no sideways scroll, and every clamped label carries its full text |
| MCP tools | **Pass** | `tools/call` is not in the API reference menu, and the MCP tools set has no `snake_case` labels. The set is empty here: no generator pages were loaded |
| Reader without `docs.maintain` | **Fail on one point, as expected (defect 2)** | Reader HTML has none of the trust, status or open-question text. The page's own JSON responses carry none of the forbidden keys. There is no status dot. How it's built and About this page exist and are closed. **The API's page JSON for the reader still carries `enforcedAt`** (`GET …/docs/pages/by-key` with the reader's bearer token). That is the D05 versus plan §8 contradiction already recorded; needs the same decision |
| Maintainer | **Fail** | The Maintain link shows, and the article's h2 list is identical to the reader's. **There is no status dot.** In `src/app/(app)/projects/[projectId]/docs/[...key]/page.tsx`, `canMaintain` is computed and passed to the header and relations, but not to `<DocsDetail>`, whose prop defaults to `false`. **needs `src/app/(app)/projects/[projectId]/docs/[...key]/page.tsx`: pass `canMaintain={canMaintain}` to `<DocsDetail>`** |
| Code example without a documented response | **Pass** | F1's visible code panel shows "No example response yet" and no `localhost` |
| Old URL, anchor, Copy as Markdown | **Fail (the F2 defect)** | The old URL with `#op-post-v1-auth-oidc-begin` returns 200, and the Markdown route for F3 returns 200 with the title. The anchor element is missing because the F2 page is hidden. It is fixed by the F2 change |
| 390 px | **Pass** | No page-level sideways scroll, the pages menu is out of the viewport (drawer), and the code panel sits inside the article, below its top |
| Deprecated page, local example, stubs and empty fields, `docs_write` refusals, `permissions.ts` depth | not run in the browser | No browser spec; covered by the unit tests in the matrix above |
| Phone "On this page" (defect 1) | not run in the browser | The 390 spec does not open the phone sections list. Defect 1 stands from the unit test |

### Screenshots and before-and-after pairs

- **After:** 40 screenshots, 4 pages × 5 widths × 2 themes, in `reports/screenshots/` (3.3 MB).
  - Pages: `api-reference`, `fleet`, `sign-in` and `business-rule`. All were taken as the reader.
  - The F3 reader view is correct: Rule, When it applies, Cases and outcomes and What can go wrong are shown, with How it's built closed and no trust text.
- **Before-and-after pairs:** could not be made here. The four original screenshots are not in the repository; they exist only as descriptions in `fixtures/screenshot-fixtures.md`.

### Defects added by the browser run

Defects 1 and 2 from the unit half still stand. The browser run adds:

3. **Maintainer status dot never renders** on the reader page. **needs `src/app/(app)/projects/[projectId]/docs/[...key]/page.tsx`:** pass `canMaintain` to `DocsDetail`.
4. **An endpoint page whose content is its operations is hidden**, while the menu links to its anchors (F2). **needs `src/features/docs/docs-page-view.ts`:** count the lede (operations, summary) in `isDocsPageHidden` and render anchored operation headings.
5. **F1's reader article shows Zod and raw permission keys.** **needs `src/features/docs/docs-tiers.ts`:** move code-level text and `module:`/`permission:`/`feature:` keys out of the reader tier.

### Left

- The Project-description assertion for "Open Docs" (not observed, because of host memory).
- The before-and-after pairs (no original images).
- Browser specs for the phone sections list, deprecated pages and local examples.
- Rerun after defects 2–5 are fixed. The setup above takes about 10 minutes. Running the API and Next on this host is what costs most of the memory.

### Cleanup

- **Processes:** the dev API, Next and every headless Chromium I started are stopped, and nothing listens on `:3008` or `:45491`.
- **Files deleted:** `.next`, `~/.cache/ms-playwright`, and the scratch database `docs_e2e_test`.
- **Kept outside the repository:** temporary scripts and logs under `/tmp/docs-e2e`, which I am deleting now.

## Fixes for defects 3-5

Uncommitted. No stored prose, guidance or live data was touched (D02).

### What changed

3. **Maintainer status dot.** `src/app/(app)/projects/[projectId]/docs/[...key]/page.tsx` passes `canMaintain={canMaintain}` to `<DocsDetail>`. Maintainers now see the dot beside the title (D04). Readers still see no dot.
4. **F2 page hidden.** `isDocsPageHidden` in `src/features/docs/docs-page-view.ts` now treats an endpoint's lede (its operations, `auth` and `dataScope`) and a non-empty page summary as content. A page whose content is its operations is shown. The `op-…` anchors were already rendered as ids on the lede's operation list (`DocsEndpointCall`, one entry per operation). They were missing only because the page was hidden, so the menu anchors now resolve. The anchors are on list entries, not `h2`/`h3` headings. Turning them into headings would mean changing `src/features/docs/components/docs-reference.tsx`, which this fix does not own.
5. **F1 reader tier.** `buildDocsTieredView` in `src/features/docs/docs-tiers.ts` now moves code-level text out of the reading flow into the closed How it's built block (D05). Code-level text means Zod calls, raw `module:`/`permission:`/`feature:` keys, and source file paths; fenced code examples are not counted. What moves:
   - reader prose (F1's Request prose) moves whole, into `request-built`;
   - sections the template does not name move whole, into `<key>-built`;
   - the endpoint's `auth` or `dataScope` sentence moves into the Request block of How it's built.

   Text is moved whole and never edited (D02). Structured fields keep their template tier: `permissions` was already `detail`. F1's `dataScope` ("… (auth.orgId) …") holds none of those patterns, so it stays in the reader.

Two existing tests in `docs-reference-article.test.tsx` asserted the old behaviour, with Zod prose in `section#request` and the source-path `auth` in the header. I updated them to expect the same stored text in How it's built. The route test fixture gained the contract's `approval` field, because the dot reads it.

### Checks

| Command | Result | Observed |
| ------- | ------ | -------- |
| `pnpm exec vitest run --maxWorkers=2 src/features/docs "src/app/(app)/projects/[projectId]/docs"` | 35 files, 221 tests passed | observed |
| The same route test with the `canMaintain` line temporarily removed from `page.tsx` (then restored) | "shows the status dot beside the title to maintainers only (D04)" failed, so the test catches defect 3 | observed |
| `pnpm exec eslint` on the 7 changed files | exit 0, no findings | observed |
| `pnpm exec prettier --check` on the 7 changed files | all formatted (after `--write`) | observed |
| New tests: `src/features/docs/docs-page-view.test.tsx` (F2 shown; summary and auth count; empty and stub still hidden; the three `op-…` ids exist outside How it's built) and `src/features/docs/docs-tiers.test.tsx` (code-level detection; F1 view; unnamed section moved; rendered reader article has no `z.strictObject`, raw keys, source path or `localhost`, and How it's built is closed and holds them) | pass | observed |
| Browser rerun of F1, F2 and Maintainer | — | not run (no browser or dev server on this host for this fix) |
| Typecheck | — | not run (host memory; MCP-only tsc fits) |

### Left

- **needs `tests/ui/docs/stripe-docs.spec.ts`:** the F1 spec checks `page.locator('article')`, and that locator contains the closed How it's built `<details>`. Playwright's `toContainText` reads `textContent`, which includes closed content. Under D05 the permission keys live in How it's built, inside the article, so the spec will still report `module:delivery`. Scope the check to the article without `[data-testid="docs-how-its-built"]`.
- The F2 anchors are operation list entries in the lede, not headings (see 4).
- Defects 1 and 2 are unchanged.

## Known limits at handoff

2026-11-16 · orchestrator. The owner chose to wrap up and deploy; these are not closed.

- **Browser rerun not completed.** The rerun after the defect 3-5 fixes was stopped by the owner mid-suite. The specs added in `71ab3355` (Open Docs without the work description, the phone "On this page" list at 390 px, F1 reader text scoped outside How it's built) have **not run**. The 40 screenshots are from the earlier run. Status: not-run.
- **Defect 2 is open.** The API page JSON for a reader still carries `enforcedAt` (D05 versus plan §8). Needs an owner decision.
- **Docs Postgres suite not run.** `docs_test` is not migrated on this host.
- **Typecheck not run on the full web app** (host memory).
- **Live PROJ revision counts** are checked at deploy, not before. Phase 9 (PROJ adoption) is not done and needs the owner's manifest approval.
