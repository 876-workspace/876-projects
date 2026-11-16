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
